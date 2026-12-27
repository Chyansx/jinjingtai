import { useMemo, useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { Action } from "./Controls";
import { workingDay } from "../model";
import { formatDate } from "../workspace-runtime";
import type { Status, PreviewMaterial } from "../ipc-contract";
import type { OrganizationScope } from "../useCaptureSession";
import {
  filterScope,
  selectScope,
  scopeProjects,
  type ScopeGroup,
} from "../scope-projects";

const batch = 50;
type Selection = {
  selected: ReadonlySet<string>;
  toggle: (
    materials: PreviewMaterial[],
    checked: boolean,
    individual?: boolean,
  ) => void;
};

function MaterialRow({
  material,
  selected,
  toggle,
}: Selection & { material: PreviewMaterial }) {
  return (
    <div className="scope-material">
      <label>
        <input
          type="checkbox"
          checked={selected.has(material.id)}
          onChange={(e) => toggle([material], e.target.checked, true)}
        />
        <span className="scope-material-titles">
          {material.items.map((item) => (
            <span key={item.id} className="scope-material-title">
              <span>{item.title}</span>
              <span
                className={`scope-material-tag${!item.used && !material.recovery ? " is-new" : ""}`}
              >
                {material.recovery
                  ? "补记候选"
                  : item.groupOnly
                    ? "已有记录摘要"
                    : item.used
                      ? "已整理"
                      : "新材料"}
              </span>
            </span>
          ))}
        </span>
      </label>
      <details>
        <summary>来源详情{material.recovery && " · 漏记补整理"}</summary>
        <p>会话启动目录　{material.cwd}</p>
        <p>此目录仅用于核对来源，实际操作的文件可能在其他位置。</p>
        {material.at && <p>{new Date(material.at).toLocaleString("zh-CN")}</p>}
      </details>
    </div>
  );
}

function ProjectMaterials({
  group,
  selected,
  toggle,
  filtered,
  showMatches,
}: Selection & { group: ScopeGroup; filtered: boolean; showMatches: boolean }) {
  const [expanded, setExpanded] = useState(showMatches);
  const [limit, setLimit] = useState(batch);
  const { name, materials, directories, sameName } = group;
  const count = materials.filter((m) => selected.has(m.id)).length;
  const regular = materials.filter((m) => !m.recovery);
  const checked = regular.filter((m) => selected.has(m.id)).length;
  const recovery = materials.length - regular.length;
  return (
    <section className="scope-project">
      <label className="scope-project-title">
        <input
          type="checkbox"
          aria-label={`选择${name}${sameName ? " · " + directories.join("、") : ""}的${filtered ? "匹配" : ""}材料，补记候选除外`}
          disabled={!regular.length}
          checked={!!regular.length && checked === regular.length}
          ref={(node) => {
            if (node)
              node.indeterminate = checked > 0 && checked < regular.length;
          }}
          onChange={(e) => toggle(regular, e.target.checked)}
        />
        <div className="scope-project-name">
          <strong>{name}</strong>
          {sameName && (
            <small className="scope-project-directory">
              来源目录　{directories.join("、") || "未提供"}
            </small>
          )}
          {recovery > 0 && <small>含 {recovery} 份补记候选，需单独勾选</small>}
        </div>
        <span>
          {count}/{materials.length} 份
        </span>
      </label>
      <details
        className="scope-project-details"
        open={expanded}
        onToggle={(e) => setExpanded(e.currentTarget.open)}
      >
        <summary>
          {expanded ? "收起材料" : "查看材料"}
          <CaretDown size={14} aria-hidden="true" />
        </summary>
        {expanded && (
          <div className="scope-material-list">
            {materials.slice(0, limit).map((m) => (
              <MaterialRow
                key={m.id}
                material={m}
                selected={selected}
                toggle={toggle}
              />
            ))}
            {limit < materials.length && (
              <button
                className="text-button"
                onClick={() => setLimit((n) => n + batch)}
              >
                加载更多材料（已显示 {limit} / {materials.length}）
              </button>
            )}
          </div>
        )}
      </details>
    </section>
  );
}

export function OrganizationScopeDialog({
  scope,
  capture,
  onStart,
  onClose,
  onInspect,
}: {
  scope: OrganizationScope;
  capture: Status | null;
  onStart: (ids: string[]) => void;
  onClose: () => void;
  onInspect: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() =>
    selectScope(new Set(), scope.materials, "add"),
  );
  const groups = useMemo(
    () => scopeProjects(scope.materials),
    [scope.materials],
  );
  const matches = useMemo(() => filterScope(groups, query), [groups, query]);
  const visible = useMemo(() => matches.flatMap((g) => g.materials), [matches]);
  const outside =
    selected.size - visible.filter((m) => selected.has(m.id)).length;
  const projects = groups.filter((g) =>
    g.materials.some((m) => selected.has(m.id)),
  ).length;
  const filtered = !!query.trim();
  const showFilter = scope.materials.length > 5 || groups.length > 3;
  const incomplete = useMemo(
    () =>
      capture?.turns.some(
        (t) =>
          workingDay(Date.parse(t.at)) === scope.date &&
          ["missing", "interrupted", "pending"].includes(t.state),
      ),
    [capture?.turns, scope.date],
  );
  const toggle: Selection["toggle"] = (materials, checked, individual) => {
    setSelected((prior) => {
      if (individual && checked && materials.length === 1)
        return new Set(prior).add(materials[0].id);
      return selectScope(prior, materials, checked ? "add" : "remove");
    });
  };
  return (
    <div className="modal-backdrop">
      <section
        className="dialog scope-dialog daily-scope-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="scope-title"
      >
        <header>
          <h2 id="scope-title">整理 {formatDate(scope.date)}</h2>
          <p>只整理勾选的材料。通过校验后直接保存，之后可编辑。</p>
          {scope.error && (
            <p className="scope-warning" role="alert">
              {scope.error}
            </p>
          )}
          {incomplete && !scope.loading && (
            <p className="scope-warning" role="status">
              当天有漏记或待检查的内容，材料可能不完整。
              <button className="text-button" onClick={onInspect}>
                查看问题
              </button>
            </p>
          )}
        </header>
        {!scope.loading && showFilter && (
          <div className="scope-filter">
            <input
              type="search"
              autoFocus
              aria-label="筛选整理材料"
              placeholder="按项目、目录或材料标题筛选"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="scope-bulk">
              <span role="status">
                {filtered
                  ? `匹配 ${visible.length} 份`
                  : `共 ${visible.length} 份`}
              </span>
              <button
                className="text-button"
                disabled={
                  !visible.some((m) => !m.recovery && !selected.has(m.id))
                }
                onClick={() => toggle(visible, true)}
              >
                {filtered ? "全选匹配" : "全选常规材料"}
              </button>
              <button
                className="text-button"
                disabled={!visible.some((m) => selected.has(m.id))}
                onClick={() => toggle(visible, false)}
              >
                {filtered ? "取消匹配" : "取消全选"}
              </button>
              {filtered && (
                <button
                  className="text-button"
                  disabled={!outside || outside === selected.size}
                  onClick={() =>
                    setSelected((prev) => selectScope(prev, visible, "retain"))
                  }
                >
                  仅保留匹配
                </button>
              )}
            </div>
          </div>
        )}
        <div className="scope-body" key={query}>
          {scope.loading ? (
            <p role="status">正在读取当天材料…</p>
          ) : (
            <>
              {!matches.length && (
                <p className="scope-warning">
                  没有匹配的材料。
                  <button className="text-button" onClick={() => setQuery("")}>
                    清除筛选
                  </button>
                </p>
              )}
              {matches.map((group) => (
                <ProjectMaterials
                  key={group.key}
                  group={group}
                  selected={selected}
                  toggle={toggle}
                  filtered={filtered}
                  showMatches={filtered && matches.length <= 3}
                />
              ))}
              <details className="scope-help">
                <summary>整理范围说明</summary>
                <p>
                  新材料只发送阶段小结的短摘录，已有事项发送短目录。必要时可在勾选范围内限次、限字读取依据。手写正文、人工修改、规划、回顾和附件不发送给模型。原记录保留在来源历程中，没有新增材料时不重复调用模型。
                </p>
                <p>
                  每份材料按整份勾选。批量选择不含补记候选。单独勾选补记后，只读取该轮必要的测试输出和产物信息，可能无法完整覆盖。
                </p>
              </details>
            </>
          )}
        </div>
        <footer className="dialog-actions">
          {!scope.loading && (
            <div className="scope-count" role="status">
              已选 {selected.size} 份材料 · {projects} 个项目
              {outside > 0 && <strong>含筛选外的 {outside} 份</strong>}
            </div>
          )}
          <Action onClick={onClose}>取消</Action>
          <Action
            ink
            disabled={scope.loading || !selected.size}
            onClick={() =>
              onStart(
                scope.materials
                  .filter((m) => selected.has(m.id))
                  .map((m) => m.id),
              )
            }
          >
            开始整理
          </Action>
        </footer>
      </section>
    </div>
  );
}
