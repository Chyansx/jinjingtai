const { ipcMain, dialog, shell, app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../integration/store.cjs");
const C = require("../integration/connection.cjs");
const O = require("../integration/consolidate.cjs");
const P = require("../integration/preferences.cjs");
const Transaction = require("../integration/file-transaction.cjs");
const { documentPath } = require("./document-path.cjs");
function storeAttachment(destination, buffer) {
  function verifyExisting() {
    if (
      fs.statSync(destination).size !== buffer.length ||
      !fs.readFileSync(destination).equals(buffer)
    )
      throw Error("ATTACHMENT_MISMATCH");
  }
  if (fs.existsSync(destination)) return verifyExisting();
  try {
    Transaction.write(destination, buffer, true);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    verifyExisting();
  }
}
function setup(win, startOrganization = (...args) => O.start(...args)) {
  // A missing authority is an explicit UI error, not a reason to skip IPC setup.
  try {
    O.recover();
  } catch {
    /* status/load report the actual local failure. */
  }
  const sync = (name, fn) =>
    ipcMain.on("jinjingtai:" + name, (event, ...args) => {
      if (event.sender !== win.webContents) {
        event.returnValue = { ok: false, error: "INVALID_SENDER" };
        return;
      }
      try {
        event.returnValue = { ok: true, value: fn(...args) };
      } catch (e) {
        event.returnValue = {
          ok: false,
          error: /^[A-Z_]+$/.test(e.message)
            ? e.message
            : "LOCAL_OPERATION_FAILED",
        };
      }
    });
  const inLibrary = (expectedLibraryId, fn) =>
    S.withLock(() => {
      S.assertLibrary(expectedLibraryId);
      return fn();
    });
  sync("load", (legacy, sample) => {
    return require("../integration/migration.cjs").migrate(
      legacy,
      sample,
      app.getPath("userData"),
    );
  });
  // A planning session is valid for one window and one original date. The
  // renderer cannot backdate its opening time to edit an expired plan.
  let plan;
  sync("plan-open", (date, libraryId) => {
    S.assertSelection(libraryId);
    if (!S.canPlan(date)) throw Error("PLAN_DATE_OUT_OF_RANGE");
    plan = { id: require("node:crypto").randomUUID(), date, libraryId };
    return plan.id;
  });
  sync("plan-close", (id) => {
    if (plan?.id === id) plan = undefined;
    return true;
  });
  sync("save", (store, revision, libraryId, planId) => {
    if (planId && (plan?.id !== planId || plan.libraryId !== libraryId))
      throw Error("PLAN_SESSION_EXPIRED");
    const saved = S.savePersonal(
      store,
      revision,
      libraryId,
      planId ? plan.date : undefined,
    );
    if (planId) plan = undefined;
    return saved;
  });
  sync("view-state", (libraryId) => {
    S.assertSelection(libraryId);
    const entries = S.read(
      path.join(S.HOME, "desktop-view.json"),
      {},
    ).libraries;
    return entries?.[libraryId] || entries?.[S.hash(S.config().library)] || {};
  });
  sync("view-state-save", (date, libraryId) => {
    const workday = S.day();
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date ||
      date > workday
    )
      throw Error("INVALID_DATE");
    S.assertSelection(libraryId);
    const file = path.join(S.HOME, "desktop-view.json"),
      view = S.read(file, {});
    const previous = view.libraries?.[libraryId];
    if (previous?.date === date && previous.workday === workday) return true;
    view.libraries = { ...view.libraries, [libraryId]: { date, workday } };
    S.atomic(file, view);
    return true;
  });
  sync("status", () => S.status());
  ipcMain.handle("jinjingtai:poll-status", (event, previous) => {
    if (event.sender !== win.webContents) throw Error("INVALID_SENDER");
    return require("./status-reader.cjs").read(previous);
  });
  ipcMain.handle(
    "jinjingtai:check-connection",
    async (event, expectedLibraryId) => {
      if (event.sender !== win.webContents) throw Error("INVALID_SENDER");
      S.assertLibrary(expectedLibraryId);
      const result = await require("../integration/connection-check.cjs").check(
        S.config(),
        C.codexHome(),
      );
      S.assertLibrary(expectedLibraryId);
      return result;
    },
  );
  let organization;
  ipcMain.handle(
    "jinjingtai:preview",
    async (event, date, libraryId, revision) => {
      if (event.sender !== win.webContents) throw Error("INVALID_SENDER");
      S.assertSelection(libraryId);
      const previewId = require("node:crypto").randomUUID();
      organization = { previewId, libraryId, date };
      const { scope, ...preview } =
        await require("./status-reader.cjs").preview(date, libraryId, revision);
      S.assertSelection(libraryId);
      if (organization?.previewId !== previewId)
        throw Error("ORGANIZATION_SCOPE_CHANGED");
      organization.scope = scope;
      return { ...preview, previewId };
    },
  );
  sync("preferences", P.readSettings);
  sync("preferences-save", (value, libraryId, original) => {
    if (!original) throw Error("PREFERENCES_CHANGED");
    return P.save(value, libraryId, original);
  });
  sync("pause", (paused, libraryId) => {
    if (typeof paused !== "boolean") throw Error("INVALID_PAUSE");
    if (!libraryId) throw Error("LIBRARY_CHANGED");
    return P.pause(paused, libraryId);
  });
  sync("workspace-list", (libraryId) => {
    const groups = new Map();
    const snapshot = S.captureSnapshot();
    if (snapshot.personal.libraryId !== libraryId)
      throw Error("LIBRARY_CHANGED");
    const projectOf = P.createProjectResolver([], snapshot.target);
    for (const stage of snapshot.stages) {
      const cwd = stage.source.cwd,
        p = projectOf(cwd),
        group = groups.get(p.workspace);
      if (group) {
        if (!group.dirs.includes(cwd)) group.dirs.push(cwd);
      } else groups.set(p.workspace, { cwd, ...p, dirs: [cwd] });
    }
    return [...groups.values()];
  });
  function cancelBeforeSwitch(checkCurrent) {
    checkCurrent();
    let target;
    try {
      target = S.canonical(S.library());
    } catch (error) {
      if (!/^(PERSONAL_DATA_|LIBRARY_)/.test(error.message)) throw error;
      // A broken authority cannot apply jobs. Allow opening its backup copy.
      return;
    }
    S.withLibraryLock(() => {
      checkCurrent();
      for (const job of S.list("jobs"))
        if (job.state === "running") O.cancel(job.id);
    }, target);
  }
  ipcMain.handle("jinjingtai:maintenance", async (event, action, libraryId) => {
    if (event.sender !== win.webContents) throw Error("INVALID_SENDER");
    if (action === "disconnect") {
      const checkCurrent = S.connectionGuard(libraryId);
      const answer = await dialog.showMessageBox(win, {
        type: "question",
        buttons: ["取消", "撤销连接"],
        defaultId: 0,
        cancelId: 0,
        message: "撤销进境台与 Codex 的连接？",
        detail:
          "停止接收新记录，移除进境台的 Hook 和记录指令。已有资料及其他 Codex 工具保留。",
      });
      if (answer.response === 0) return { cancelled: true };
      return C.disconnect(checkCurrent);
    }
    if (["open-library", "open-state", "guide", "licenses"].includes(action)) {
      const file =
        action === "open-state"
          ? S.HOME
          : action === "open-library"
            ? S.assertSelection(libraryId)
            : documentPath(app.getAppPath(), app.isPackaged, action);
      if (!fs.existsSync(file)) throw Error("FILE_MISSING");
      const failure = await shell.openPath(file);
      if (failure) throw Error("OPEN_FAILED");
      return { opened: true };
    }
    if (action === "backup") {
      S.assertLibrary(libraryId);
      const chosen = await dialog.showOpenDialog(win, {
        title: "选择备份保存位置",
        properties: ["openDirectory", "createDirectory"],
      });
      if (chosen.canceled) return { cancelled: true };
      S.assertLibrary(libraryId);
      const node = require("../integration/node-runtime.cjs").materialize(
        require("../integration/node-runtime.cjs").source(
          app.getAppPath(),
          S.config().runtimeNode,
        ),
        path.join(S.HOME, "runtime", "node.exe"),
      );
      const result = await new Promise((resolve, reject) => {
        require("node:child_process").execFile(
          node,
          [
            path.join(__dirname, "..", "integration", "preferences.cjs"),
            "backup",
            chosen.filePaths[0],
            libraryId,
          ],
          {
            windowsHide: true,
            env: { ...process.env, JINJINGTAI_HOME: S.HOME },
            timeout: 600000,
          },
          (error, stdout, stderr) => {
            if (error) {
              const code = stderr.trim();
              return reject(
                Error(
                  [
                    "LIBRARY_CHANGED",
                    "BACKUP_DESTINATION_INSIDE_LIBRARY",
                  ].includes(code)
                    ? code
                    : "BACKUP_FAILED",
                ),
              );
            }
            try {
              resolve(JSON.parse(stdout));
            } catch {
              reject(Error("BACKUP_FAILED"));
            }
          },
        );
      });
      shell.showItemInFolder(result.path);
      return result;
    }
    if (action === "scope") {
      const checkCurrent = S.connectionGuard(libraryId);
      const c = S.config();
      if (
        c.connectionError ||
        c.disconnected ||
        (!c.enabled && !c.paused) ||
        !c.instructionFiles?.length
      )
        throw Error("CONNECTION_NOT_INSTALLED");
      const choice = await dialog.showMessageBox(win, {
        type: "question",
        buttons: ["所有正常目录", "选择部分目录", "取消"],
        cancelId: 2,
        defaultId: c.scopeMode === "all-workspaces" ? 0 : 1,
        message: "调整采集范围",
        detail: "资料库不变；仍排除内部任务，不导入完整历史聊天。",
      });
      if (choice.response === 2) return { cancelled: true };
      const roots =
        choice.response === 1
          ? await dialog.showOpenDialog(win, {
              title: "选择允许采集的工作目录",
              properties: ["openDirectory", "multiSelections"],
            })
          : { canceled: false, filePaths: [] };
      if (roots.canceled) return { cancelled: true };
      return C.install(
        {
          library: c.library,
          roots: roots.filePaths,
          node: c.runtimeNode,
          codex: c.codex,
          scopeMode: choice.response === 0 ? "all-workspaces" : "selected",
          paused: !!c.paused,
        },
        checkCurrent,
      );
    }
    if (action === "library") {
      const checkCurrent = S.connectionGuard(libraryId, true);
      const c = S.config();
      const firstUse = S.needsInitialization();
      const chosen = await dialog.showOpenDialog(win, {
        title: "选择进境台资料库文件夹",
        properties: ["openDirectory", "createDirectory"],
      });
      if (chosen.canceled) return { cancelled: true };
      const library = chosen.filePaths[0];
      checkCurrent();
      if (
        !firstUse &&
        S.canonical(library) ===
          (fs.existsSync(c.library) ? S.canonical(c.library) : c.library)
      ) {
        S.library();
        return { cancelled: true };
      }
      const answer = firstUse
        ? { response: 1 }
        : await dialog.showMessageBox(win, {
            type: "question",
            buttons: ["取消", "切换资料库"],
            defaultId: 0,
            cancelId: 0,
            message: "切换到另一个资料库？",
            detail:
              "原资料保留；读取所选资料库，不搬移、不合并。采集范围及暂停状态保持原设置。",
          });
      if (answer.response === 0) return { cancelled: true };
      if (!firstUse) cancelBeforeSwitch(checkCurrent);
      return S.selectLibrary(library, checkCurrent);
    }
    throw Error("INVALID_ACTION");
  });
  sync("organize", (date, ids, options) => {
    if (!options?.expectedLibraryId) throw Error("LIBRARY_CHANGED");
    if (
      !organization?.scope ||
      organization.date !== date ||
      organization.libraryId !== options.expectedLibraryId ||
      organization.previewId !== options.previewId ||
      !Array.isArray(ids) ||
      !ids.length ||
      ids.some((id) => !organization.scope.signatures.has(id))
    )
      throw Error("ORGANIZATION_SCOPE_CHANGED");
    const result = startOrganization(date, ids, {
      dailySummary: true,
      expectedLibraryId: organization.libraryId,
      preview: organization.scope,
    });
    organization = undefined;
    return result;
  });
  sync("organizer-history", (id, libraryId) => O.history(id, libraryId));
  sync("apply", (id, libraryId) => inLibrary(libraryId, () => O.apply(id)));
  sync("cancel", (id, libraryId) => inLibrary(libraryId, () => O.cancel(id)));
  sync("job-materials", (id, libraryId) => {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("INVALID_ID");
    const j = O.history(id, libraryId);
    const ids = new Set([
      ...(j.unprocessed || []),
      ...(j.skippedSources || []),
    ]);
    return {
      date: j.date,
      items: (j.materials || [])
        .filter((i) => ids.has(i.id))
        .map((i) => ({
          id: i.id,
          title: i.title,
          summary: i.summary,
          protected: (j.skippedSources || []).includes(i.id),
        })),
    };
  });
  sync("candidate-review", (id, decision, libraryId) =>
    inLibrary(libraryId, () => {
      if (!/^[a-f0-9]{64}$/.test(id)) throw Error("INVALID_ID");
      const s = S.read(path.join(S.library(), "stages", id + ".json"));
      if (!s) throw Error("NOT_FOUND");
      if (decision === "accept") {
        S.authorize(s.source.cwd);
        S.atomic(path.join(S.library(), "bindings", id + ".json"), {
          stage: id,
          digest: s.digest,
          call: s.source.call,
          mode: "user-reviewed",
          at: new Date().toISOString(),
        });
      } else if (decision === "discard")
        S.atomic(path.join(S.library(), "excluded", id + ".json"), {
          id,
          at: new Date().toISOString(),
        });
      else throw Error("INVALID_DECISION");
      return true;
    }),
  );
  sync("candidate", (id, libraryId) => {
    if (!/^[a-f0-9]{64}$/.test(id)) throw Error("INVALID_ID");
    return S.read(
      path.join(S.assertLibrary(libraryId), "stages", id + ".json"),
    );
  });
  sync("visibility", (id, hidden, libraryId) =>
    inLibrary(libraryId, () => {
      if (!/^[a-f0-9]{64}$/.test(id) || typeof hidden !== "boolean")
        throw Error("INVALID_ID");
      const stage = S.read(
        path.join(S.library(), "stages", id + ".json"),
        null,
      );
      if (!stage || !S.bound(stage)) throw Error("SOURCE_NOT_BOUND");
      S.atomic(path.join(S.library(), "visibility", id + ".json"), {
        id,
        hidden,
        sourceIds: stage.items.map((_, n) => id + ":" + n),
        reason: "user_visibility",
        at: new Date().toISOString(),
      });
      return S.personal();
    }),
  );
  sync("source-info", (ids, libraryId) => {
    if (!Array.isArray(ids) || ids.length > 160) throw Error("INVALID_ID");
    const target = S.assertLibrary(libraryId);
    return [...new Set(ids.map((id) => String(id).split(":")[0]))].flatMap(
      (id) => {
        if (!/^[a-f0-9]{64}$/.test(id)) return [];
        const stage = S.read(path.join(target, "stages", id + ".json"), null);
        return stage ? [{ id, ...stage.source }] : [];
      },
    );
  });
  sync("open-source", (id, libraryId) => {
    if (!/^[a-f0-9]{64}$/.test(id)) throw Error("INVALID_ID");
    const file = path.join(S.assertLibrary(libraryId), "stages", id + ".json");
    if (!fs.existsSync(file)) throw Error("SOURCE_MISSING");
    shell.showItemInFolder(file);
    return true;
  });
  ipcMain.handle("jinjingtai:connect", async (event, libraryId) => {
    if (event.sender !== win.webContents) throw Error("INVALID_SENDER");
    const firstUse = S.needsInitialization();
    const checkCurrent = S.connectionGuard(libraryId, firstUse);
    const current = S.config();
    const existing =
      !!current.installedAt || !!current.instructionFiles?.length;
    const library = existing
      ? { canceled: false, filePaths: [S.library()] }
      : await dialog.showOpenDialog(win, {
          title: "选择进境台资料库文件夹",
          properties: ["openDirectory", "createDirectory"],
        });
    if (library.canceled) return { cancelled: true };
    const range = existing
      ? { response: current.scopeMode === "all-workspaces" ? 0 : 1 }
      : await dialog.showMessageBox(win, {
          type: "question",
          buttons: ["所有正常工作目录", "选择部分目录", "取消"],
          defaultId: 0,
          cancelId: 2,
          message: "选择采集范围",
          detail:
            "所有目录模式适用于本 Codex 配置中的聊天和项目；仍核准真实工作目录，并排除资料库、运行目录和内部整理。不会导入过去的完整聊天。",
        });
    if (range.response === 2) return { cancelled: true };
    const scopeMode = range.response === 0 ? "all-workspaces" : "selected";
    const roots = existing
      ? { canceled: false, filePaths: current.roots || [] }
      : scopeMode === "selected"
        ? await dialog.showOpenDialog(win, {
            title: "选择允许采集的工作目录（包含子目录）",
            properties: ["openDirectory", "multiSelections"],
          })
        : { canceled: false, filePaths: [] };
    if (roots.canceled) return { cancelled: true };
    checkCurrent();
    if (
      !firstUse &&
      current.library !== library.filePaths[0] &&
      S.personal().store.records.length
    ) {
      const answer = await dialog.showMessageBox(win, {
        type: "question",
        buttons: ["取消", "切换资料库"],
        defaultId: 0,
        cancelId: 0,
        message: "切换到另一个资料库？",
        detail:
          "原资料保留在原文件夹；当前窗口将读取所选资料库，不自动搬移或合并旧资料。",
      });
      if (answer.response === 0) return { cancelled: true };
    }
    if (!existing && !firstUse) cancelBeforeSwitch(checkCurrent);
    const actualNode = require("../integration/node-runtime.cjs").source(
      path.join(__dirname, ".."),
      current.runtimeNode,
    );
    if (!actualNode || !fs.existsSync(actualNode))
      throw Error("RUNTIME_NODE_MISSING");
    const codex = C.resolveCodex(current.codex);
    return C.install(
      {
        library: library.filePaths[0],
        roots: roots.filePaths,
        node: actualNode,
        codex,
        scopeMode,
        paused: !!current.paused,
      },
      checkCurrent,
    );
  });
  // A picker may resolve after the original edit session was closed, even
  // when the user has since reopened the same record in the same library.
  let picker;
  ipcMain.on("jinjingtai:cancel-attachment", (event, editSession) => {
    if (event.sender === win.webContents && picker?.editSession === editSession)
      picker = undefined;
  });
  win.webContents.on?.("did-start-loading", () => {
    picker = undefined;
  });
  ipcMain.handle(
    "jinjingtai:attachment",
    async (event, expectedLibraryId, editSession) => {
      if (event.sender !== win.webContents) throw Error("INVALID_SENDER");
      S.assertLibrary(expectedLibraryId);
      if (!editSession || typeof editSession !== "string")
        throw Error("INVALID_EDIT_SESSION");
      const request = { editSession };
      picker = request;
      let chosen;
      try {
        chosen = await dialog.showOpenDialog(win, {
          title: "添加本地附件",
          properties: ["openFile", "multiSelections"],
        });
        if (
          picker !== request ||
          chosen.canceled ||
          event.sender.isDestroyed?.()
        )
          return [];
      } finally {
        if (picker === request) picker = undefined;
      }
      return S.withLock(() => {
        const library = S.assertLibrary(expectedLibraryId);
        const limit = 20 * 1024 * 1024;
        if (chosen.filePaths.some((file) => fs.statSync(file).size > limit))
          throw Error("ATTACHMENT_TOO_LARGE");
        return chosen.filePaths.map((file) => {
          const buffer = fs.readFileSync(file);
          if (buffer.length > limit) throw Error("ATTACHMENT_TOO_LARGE");
          const digest = S.hash(buffer.toString("base64")),
            ext = path
              .extname(file)
              .toLowerCase()
              .replace(/[^.a-z0-9]/g, "")
              .replace(/^\.$/, "");
          const id = digest + ext,
            destination = path.join(library, "attachments", id);
          fs.mkdirSync(path.dirname(destination), { recursive: true });
          storeAttachment(destination, buffer);
          return { id, name: path.basename(file), size: buffer.length };
        });
      });
    },
  );
  ipcMain.handle("jinjingtai:open-attachment", async (event, id, libraryId) => {
    if (event.sender !== win.webContents) throw Error("INVALID_SENDER");
    if (!/^[a-f0-9]{64}(\.[a-z0-9]+)?$/.test(id))
      throw Error("INVALID_ATTACHMENT");
    const file = path.join(S.assertLibrary(libraryId), "attachments", id);
    if (!fs.existsSync(file)) throw Error("SOURCE_MISSING");
    if (await shell.openPath(file)) throw Error("ATTACHMENT_OPEN_FAILED");
    return true;
  });
}
module.exports = { setup };
