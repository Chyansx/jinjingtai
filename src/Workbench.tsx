import { WorkspaceSidebar } from "./components/WorkspaceSidebar";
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
  return (
    <div
      className={`workbench ${showing ? "has-drawer" : ""} ${context.compactNavigation ? "compact-navigation" : ""}`}
      style={{ "--reading-font": `${prefs.fontSize}px` } as React.CSSProperties}
    >
      <WorkspaceSidebar {...context} />
      <WorkspaceNotice {...context} receipt />
      <main className="main-area" inert={modalOpen || expanded}>
        {!expanded && <WorkspaceNotice {...context} />}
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
          {context.mainPage === "工作台" && <WorkdayNavigation {...context} />}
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
      {showing && <RecordDrawer {...context} />}
      <WorkspaceDialogs context={context} />
    </div>
  );
}
