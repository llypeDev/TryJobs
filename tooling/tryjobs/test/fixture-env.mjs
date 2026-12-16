import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// The test commands are executable sh scripts. Windows does not resolve
// shebangs on PATH, so run these same fixtures through Git for Windows.
export function fixtureEnv(bin) {
  const PATH = [bin, process.env.PATH].join(path.delimiter);
  if (process.platform !== "win32") return { PATH };
  const shell = [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs/Git/bin/bash.exe"),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Git/bin/bash.exe"),
  ].find((file) => file && existsSync(file));
  if (!shell) throw new Error("Git Bash is required for the CLI shell fixtures on Windows.");
  const loader = pathToFileURL(path.join(import.meta.dirname, "windows-fixtures.mjs"));
  return {
    PATH,
    NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${loader.href}`].filter(Boolean).join(" "),
    // Preserve Docker format strings like {{.Server.Version}} verbatim.
    MSYS: "noglob",
    TRYJOBS_TEST_BIN: bin,
    TRYJOBS_TEST_SHELL: shell,
  };
}
