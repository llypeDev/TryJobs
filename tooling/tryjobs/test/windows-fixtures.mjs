import childProcess from "node:child_process";
import { existsSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";

// Only loaded into CLI subprocesses that have a dedicated fake command directory.
for (const method of ["spawn", "spawnSync"]) {
  const original = childProcess[method];
  childProcess[method] = (command, args, options) => {
    if (command === "docker" || command === "ufw") {
      const fixture = path.join(process.env.TRYJOBS_TEST_BIN, command);
      if (existsSync(fixture)) {
        return original(process.env.TRYJOBS_TEST_SHELL, [fixture, ...args], options);
      }
      if (command === "docker") throw new Error("Missing Docker fixture");
    }
    return original(command, args, options);
  };
}
syncBuiltinESMExports();
