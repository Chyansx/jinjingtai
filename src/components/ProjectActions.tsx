import { ActionMenu } from "./ActionMenu";
import type { Project } from "../model";

export function ProjectActions({
  project,
  rename,
  archive,
}: {
  project: Project;
  rename: () => void;
  archive: () => void;
}) {
  return (
    <ActionMenu
      key={project.id}
      name="project"
      label="项目选项"
      items={[
        { label: "重命名项目", perform: rename },
        {
          label: project.archived ? "取消归档" : "归档项目",
          perform: archive,
          className: "project-archive-action",
        },
      ]}
    />
  );
}
