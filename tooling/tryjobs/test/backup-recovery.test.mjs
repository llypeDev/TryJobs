import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const cli = path.resolve(import.meta.dirname, "../dist/index.js");

// Keep real tar and filesystem operations. Replace only external services so
// this test cannot stop a running deployment and works without Docker or age.
const mock = `
const cp = require("node:child_process");
const fs = require("node:fs");
const spawn = cp.spawnSync;
cp.spawnSync = (program, args, options) => {
  if (program === "age") {
    fs.writeFileSync(args[args.indexOf("-o") + 1], "partial");
    return { status: 1, stderr: "encryption failed" };
  }
  if (program !== "docker") return spawn(program, args, options);
  fs.appendFileSync("calls", args.join(" ") + "\\n");
  if (args.includes("pg_dump")) {
    const fd = options.stdio[1];
    if (typeof fd !== "number") throw Error("expected direct file output");
    fs.writeSync(fd, Buffer.from([0, 255, 128, 0, 1]));
  }
  if (args.includes("pg_restore")) return { status: 1, stderr: "restore failed" };
  return { status: 0, stdout: "", stderr: "" };
};
require("node:module").syncBuiltinESMExports();
`;

test("backup publishes only finished archives and a failed restore keeps writers stopped", async (t) => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "tryjobs-recovery-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const stub = path.join(cwd, "services.cjs");
  await writeFile(stub, mock);
  await writeFile(path.join(cwd, "tryjobs.config.json"), JSON.stringify({ storage: "s3", image: "test" }));
  await writeFile(path.join(cwd, ".env"), "POSTGRES_DB=synthetic\n");
  const run = (...args) => spawnSync(process.execPath, ["--require", stub, cli, ...args], {
    cwd, encoding: "utf8",
    env: { ...process.env, TMP: cwd, TEMP: cwd, TMPDIR: cwd, AGE_RECIPIENT: "synthetic" },
  });
  const backups = path.join(cwd, "backups");
  const failed = run("backup", cwd, "--encrypt");
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /encryption failed/);
  assert.deepEqual(await readdir(backups), []);

  const made = run("backup", cwd);
  assert.equal(made.status, 0, made.stderr);
  const archive = path.join(backups, (await readdir(backups))[0]);
  await writeFile(path.join(cwd, "calls"), "");
  const restored = run("restore", archive, cwd, "--force", "--non-interactive");
  assert.notEqual(restored.status, 0);
  assert.match(restored.stderr, /not restarted/);
  const calls = await readFile(path.join(cwd, "calls"), "utf8");
  assert.match(calls, /pg_restore .*--single-transaction/);
  assert.doesNotMatch(calls, /up -d app scheduler/);
  assert.ok(!(await readdir(cwd)).some((name) => name.startsWith("tryjobs-restore-")));
});
