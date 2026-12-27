import { WorkspaceSidebar } from "./components/WorkspaceSidebar";
import { GlobalSearch } from "./components/GlobalSearch";
import { WorkspaceDialogs } from "./components/WorkspaceDialogs";
import { WorkspaceNotice } from "./components/WorkspaceNotice";
import "./workspace.css";

import { useWorkspace } from "./useWorkspace";
import { useLibrarySession, type LibrarySession } from "./useLibrarySession";
import { CalendarPage } from "./views/CalendarPage";
import { ProjectsPage } from "./views/ProjectsPage";
import { RecordDrawer } from "./views/RecordDrawer";
import { RetrospectivePage } from "./views/RetrospectivePage";
import { SettingsPage } from "./views/SettingsPage";
import { TodayPage } from "./views/TodayPage";
import { LibraryNotice } from "./components/LibraryNotice";
import { WorkdayNavigation } from "./components/WorkdayNavigation";
import { readLibrary } from "./workspace-runtime";

export function App() {
  const session = useLibrarySession(readLibrary);
  return <Workspace key={session.libraryId} session={session} />;
}

function Workspace({ session }: { session: LibrarySession }) {
  const context = useWorkspace(session);
  const { store, page, prefs, date, drawer, modalOpen, capture, mainRef } =
    context;
  const showing = !!drawer && !(drawer.mode === "add" && drawer.inline);
  const expanded = showing && context.drawerExpanded;
  const searching = context.searchOpen && !context.guard;
  // Keep an undo action and its outcome inside the modal's focus boundary.
  // Page-specific receipts and navigation actions stay on the page.
  const inSearch =
    searching &&
    !context.notice?.savedOn &&
    !context.notice?.action &&
    !context.notice?.resultDate;
  const notice = (
    <WorkspaceNotice {...context} modalOpen={modalOpen && !inSearch} />
  );
  return (
    <div
      className={`workbench ${showing ? "has-drawer" : ""} ${context.compactNavigation ? "compact-navigation" : ""}`}
      style={{ "--reading-font": `${prefs.fontSize}px` } as React.CSSProperties}
    >
      <WorkspaceSidebar {...context} />
      <div className="workspace-body">
        <main
          className="main-area"
          inert={modalOpen || expanded || !!context.searchSelection}
        >
          {page === "今日" &&
            !context.records.length &&
            !drawer &&
            !context.noteEdit &&
            !store.plans?.[date]?.trim() &&
            !store.notes[date]?.lesson?.trim() &&
            !store.notes[date]?.tomorrow?.trim() && (
              <img
                className="main-ink-landscape"
                src="./assets/corner-pine-rocks.png"
                alt=""
                aria-hidden="true"
              />
            )}
          <div
            className={`reading-pane ${page === "日历" ? "calendar-pane" : ""}`}
            ref={mainRef}
            onScroll={(e) => context.rememberScroll(e.currentTarget.scrollTop)}
          >
            {context.mainPage === "工作台" && (
              <WorkdayNavigation {...context} />
            )}
            {context.libraryFailure &&
              context.panelEditing &&
              (page === "项目" || page === "回望") && (
                <LibraryNotice
                  failure={context.libraryFailure}
                  reload={context.refreshSettings}
                  path={capture?.config.library}
                  editing
                />
              )}
            {page === "今日" ? (
              <TodayPage {...context} />
            ) : page === "日历" ? (
              <CalendarPage {...context} />
            ) : page === "项目" ? (
              <ProjectsPage {...context} />
            ) : page === "回望" ? (
              <RetrospectivePage {...context} />
            ) : (
              <SettingsPage {...context} />
            )}
          </div>
        </main>
        <GlobalSearch
          today={context.today}
          store={store}
          open={searching}
          notice={inSearch && context.notice ? notice : null}
          selection={context.searchSelection}
          inert={modalOpen || expanded}
          refine={context.launchSearch}
          close={context.closeSearch}
          onOpen={context.openSearchResult}
          focusTarget={context.searchFocus}
        />
      </div>
      {showing && <RecordDrawer {...context} />}
      {!inSearch && notice}
      <WorkspaceDialogs context={context} />
    </div>
  );
}
