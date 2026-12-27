import {
  ArrowBendUpLeft,
  BookOpenText,
  CalendarBlank,
  FolderSimple,
  GearSix,
  MagnifyingGlass,
  SidebarSimple,
} from "@phosphor-icons/react";
import type { WorkspaceContext } from "../useWorkspace";
import { IconButton } from "./Controls";

const destinations = [
  ["工作台", CalendarBlank],
  ["项目", FolderSimple],
  ["回望", BookOpenText],
] as const;

export function WorkspaceSidebar({
  mainPage,
  workbenchView,
  go,
  returnLabel,
  returnToSource,
  searchButtonRef,
  launchSearch,
  searchSelection,
  modalOpen,
  compactNavigation,
  setCompactNavigation,
}: Pick<
  WorkspaceContext,
  | "mainPage"
  | "workbenchView"
  | "go"
  | "returnLabel"
  | "returnToSource"
  | "searchButtonRef"
  | "launchSearch"
  | "searchSelection"
  | "modalOpen"
  | "compactNavigation"
  | "setCompactNavigation"
>) {
  return (
    <aside className="sidebar" inert={modalOpen} aria-label="进境台">
      <div className="brand">
        <img src="./assets/ink-circle.png" alt="" />
        <h2>进境台</h2>
      </div>
      <nav aria-label="主要导航">
        <button
          ref={searchButtonRef}
          aria-label="搜索本地资料"
          title="搜索本地资料"
          className={`nav-item search-launch ${searchSelection ? "selected ink-selected" : ""}`}
          aria-current={searchSelection ? "page" : undefined}
          onClick={launchSearch}
        >
          <MagnifyingGlass />
          <span>搜索</span>
        </button>
        {destinations.map(([label, Icon]) => {
          const selected = !searchSelection && mainPage === label;
          return (
            <button
              key={label}
              className={`nav-item ${selected ? "selected ink-selected" : ""}`}
              aria-current={selected ? "page" : undefined}
              title={compactNavigation ? label : undefined}
              onClick={() => go(label === "工作台" ? workbenchView : label)}
            >
              <Icon weight={selected ? "duotone" : "regular"} />
              <span>{label}</span>
            </button>
          );
        })}
        {returnLabel && !searchSelection && (
          <button
            className="nav-item return-link"
            aria-keyshortcuts="Alt+ArrowLeft"
            onClick={returnToSource}
            title={`返回${returnLabel}（Alt + ←）`}
          >
            <ArrowBendUpLeft aria-hidden="true" />
            <span>返回{returnLabel}</span>
          </button>
        )}
      </nav>
      <p className="sidebar-verse">
        见日有所行，
        <br />
        知身有所至
      </p>
      <img
        className="sidebar-landscape"
        src="./assets/sidebar-landscape.png"
        alt=""
      />
      <div className="sidebar-bottom">
        <button
          className={`nav-item ${!searchSelection && mainPage === "设置" ? "selected ink-selected" : ""}`}
          aria-current={
            !searchSelection && mainPage === "设置" ? "page" : undefined
          }
          title={compactNavigation ? "设置" : undefined}
          onClick={() => go("设置")}
        >
          <GearSix />
          <span>设置</span>
        </button>
        <IconButton
          label={compactNavigation ? "展开侧栏" : "收起侧栏"}
          aria-expanded={!compactNavigation}
          onClick={() => setCompactNavigation(!compactNavigation)}
        >
          <SidebarSimple />
        </IconButton>
      </div>
    </aside>
  );
}
