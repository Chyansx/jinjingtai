// Only these registered names can select a fixture or an Electron scenario.
const suites = [
  "client-simplicity",
  "daily-writing",
  "workspace-resilience",
  "settings-hierarchy",
  "content-distillation",
  "redesign",
  "workday-navigation",
  "search-navigation",
  "organization-scope",
  "organizer-history",
  "reading-and-dialogs",
  "continuous-reading",
  "period-copy",
  "project-reading",
  "attachment-lifecycle",
  "job-application",
  "ux-fixes",
];
module.exports = Object.fromEntries(
  suites.map((name) => [
    name,
    {
      fixture: ["redesign", "ux-fixes", "daily-writing"].includes(name)
        ? name
        : "client-simplicity",
      load: () => require("./" + name + "-qa.cjs"),
    },
  ]),
);
