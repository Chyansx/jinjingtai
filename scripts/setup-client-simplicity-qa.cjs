const { execFileSync } = require("node:child_process");
const path = require("node:path");
const fixture = JSON.parse(
  execFileSync(
    process.execPath,
    [path.join(__dirname, "setup-redesign-qa.cjs")],
    { encoding: "utf8" },
  ),
);
process.env.JINJINGTAI_HOME = fixture.home;
const S = require("../integration/store.cjs");
S.atomic(path.join(fixture.home, "connection.json"), {
  ...S.config(),
  instructionFiles: [path.join(fixture.home, "qa-instructions.md")],
});
for (const date of [fixture.day, fixture.oldMonth]) {
  const id = "simplicity-saved-" + date;
  S.atomic(path.join(fixture.library, "jobs", id + ".json"), {
    id,
    date,
    state: "complete",
    applied: true,
    policy: "daily-work-v3",
    added: 0,
  });
}
for (let n = 0; n < 12; n++) {
  S.atomic(
    path.join(fixture.library, "events", "simplicity-old-error-" + n + ".json"),
    {
      type: "error",
      code: n % 2 ? "GATE_REQUIRED" : "GATE_EXPIRED_OR_CHANGED",
      at: fixture.oldMonth + "T12:00:00Z",
    },
  );
}
console.log(JSON.stringify({ ...fixture, mode: "client-simplicity" }));
