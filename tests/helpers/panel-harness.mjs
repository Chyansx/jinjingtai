import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as model from "../../src/model.ts";
import * as personal from "../../src/personal-workspace.ts";
import * as projectDisplay from "../../src/project-display.ts";
import * as commands from "../../src/personal-commands.ts";
import * as threadCommands from "../../src/thread-commands.ts";
import * as textMatch from "../../src/text-match.ts";
import * as usage from "../../src/record-usage.ts";

const { transpileModule, ModuleKind, ScriptTarget, JsxEmit } = createRequire(
  import.meta.url,
)("typescript");
export const Action = () => {};

// Exercise the real component callbacks with queued guards and persistent hooks.
// Desktop QA separately verifies DOM, focus, IPC and disk persistence.
export function panelHarness(file, props) {
  const values = [];
  let cursor = 0;
  let effects = [];
  let layouts = [];
  let tree;
  const react = {
    useState(initial) {
      const slot = cursor++;
      if (!(slot in values))
        values[slot] = typeof initial === "function" ? initial() : initial;
      return [
        values[slot],
        (value) => {
          values[slot] =
            typeof value === "function" ? value(values[slot]) : value;
        },
      ];
    },
    useMemo(factory, deps) {
      const slot = cursor++;
      const cached = values[slot];
      if (
        !cached ||
        deps.length !== cached.deps.length ||
        deps.some((dep, i) => dep !== cached.deps[i])
      )
        values[slot] = { deps, value: factory() };
      return values[slot].value;
    },
    useRef(initial) {
      const slot = cursor++;
      return (values[slot] ||= { current: initial });
    },
    useCallback(callback, deps) {
      return react.useMemo(() => callback, deps);
    },
    useLayoutEffect(effect, deps) {
      queueEffect(layouts, effect, deps);
    },
    useEffect(effect, deps) {
      queueEffect(effects, effect, deps);
    },
  };
  function queueEffect(queue, effect, deps) {
    const slot = cursor++;
    const previous = values[slot];
    if (
      !previous ||
      !deps ||
      deps.length !== previous.deps?.length ||
      deps.some((dep, i) => dep !== previous.deps?.[i])
    ) {
      queue.push(() => {
        previous?.cleanup?.();
        values[slot] = { deps, cleanup: effect() };
      });
    }
  }
  const runtime = {
    jsx: (type, props, key) => ({ type, props, key }),
    jsxs: (type, props, key) => ({ type, props, key }),
    Fragment: Symbol("Fragment"),
  };
  const loaded = new Map();
  function load(
    name,
    parent = new URL("../../src/components/", import.meta.url),
  ) {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return runtime;
    if (name === "@phosphor-icons/react")
      return { ArrowLeft: "svg", PencilSimpleLine: "svg" };
    if (name === "../personal-commands") return commands;
    if (name === "../thread-commands") return threadCommands;
    if (name === "../text-match") return textMatch;
    if (name === "../record-usage") return usage;
    if (name === "../model") return model;
    if (name === "../personal-workspace") return personal;
    if (name === "../project-display") return projectDisplay;
    if (name === "./Controls") return { Action };
    const path = new URL(name, parent);
    const file = /\.tsx?$/.test(path.pathname)
      ? path
      : [".ts", ".tsx"]
          .map((extension) => new URL(path.href + extension))
          .find((candidate) => existsSync(candidate));
    if (!file) throw new Error(`无法加载 ${name}，引用位置为 ${parent.href}`);
    if (loaded.has(file.href)) return loaded.get(file.href);
    const module = { exports: {} };
    const source = readFileSync(file, "utf8");
    const output = transpileModule(source, {
      fileName: file.pathname,
      compilerOptions: {
        module: ModuleKind.CommonJS,
        target: ScriptTarget.ES2022,
        jsx: JsxEmit.ReactJSX,
      },
    }).outputText;
    new Function("require", "module", "exports", output)(
      (specifier) => load(specifier, file),
      module,
      module.exports,
    );
    loaded.set(file.href, module.exports);
    return module.exports;
  }
  const Panel = load(file)[file.replace(/^\.\.\//, "").replace(/\.tsx?$/, "")];
  function render(next = props) {
    props = next;
    cursor = 0;
    layouts = [];
    effects = [];
    tree = Array.isArray(props)
      ? Panel(...props)
      : Panel(
          props.store
            ? { ...props, workContext: model.buildWorkContext(props.store) }
            : props,
        );
    layouts.forEach((effect) => effect());
    effects.forEach((effect) => effect());
    return tree;
  }
  function descendants(node) {
    if (Array.isArray(node)) return node.flatMap((child) => descendants(child));
    if (!node || typeof node !== "object") return [];
    return [node, ...descendants(node.props?.children)];
  }
  const nodes = () => descendants(tree);
  const text = (node) =>
    Array.isArray(node)
      ? node.map(text).join("")
      : node && typeof node === "object"
        ? text(node.props?.children)
        : String(node ?? "");
  function button(label) {
    const found = nodes().find(
      (node) =>
        (node.type === "button" || node.type === Action) &&
        text(node).trim() === label,
    );
    assert.ok(found, `找不到按钮：${label}`);
    return found;
  }
  render();
  return {
    render,
    nodes,
    text,
    button,
    get value() {
      return tree;
    },
    unmount() {
      values.forEach((slot) => slot?.cleanup?.());
      values.length = 0;
      tree = undefined;
    },
  };
}
