import type { PreviewMaterial } from "./ipc-contract.ts";
import { matchesFields, searchTokens } from "./text-match.ts";
type ScopeMaterial = {
  cwd: string;
  project?: { id?: string; name?: string; workspace?: string };
};

export function scopeProjects<T extends ScopeMaterial>(materials: T[]) {
  const groups = new Map<
    string,
    { key: string; name: string; materials: T[]; directories: Set<string> }
  >();
  for (const material of materials) {
    const key = material.project?.id || material.cwd;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: material.project?.name || "待归属项目",
        materials: [],
        directories: new Set(),
      };
      groups.set(key, group);
    }
    group.materials.push(material);
    const directory = material.project?.workspace || material.cwd;
    if (directory) group.directories.add(directory);
  }
  const names = new Map<string, number>();
  for (const group of groups.values())
    names.set(group.name, (names.get(group.name) || 0) + 1);
  return [...groups.values()].map((group) => ({
    ...group,
    directories: [...group.directories],
    sameName: names.get(group.name)! > 1,
  }));
}

export type ScopeGroup = ReturnType<
  typeof scopeProjects<PreviewMaterial>
>[number];
export function filterScope(groups: ScopeGroup[], query: string) {
  const terms = searchTokens(query);
  if (!terms.length) return groups;
  return groups.flatMap((group) => {
    const materials = group.materials.filter((material) =>
      matchesFields(terms, [
        group.name,
        material.project?.workspace,
        material.cwd,
        ...material.items.map((i) => i.title),
      ]),
    );
    return materials.length ? [{ ...group, materials }] : [];
  });
}

// Bulk selection never grants access to a missed turn. Only the individual
// material checkbox may add a recovery candidate.
export function selectScope(
  previous: ReadonlySet<string>,
  materials: PreviewMaterial[],
  operation: "add" | "remove" | "retain",
) {
  if (operation === "retain")
    return new Set(
      materials.filter((m) => previous.has(m.id)).map((m) => m.id),
    );
  const next = new Set(previous);
  for (const m of materials) {
    if (operation === "remove") next.delete(m.id);
    else if (!m.recovery) next.add(m.id);
  }
  return next;
}
