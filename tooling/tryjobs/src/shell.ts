import { spawnSync } from "node:child_process";

export function run(
  program: string,
  commandArgs: string[],
  options: {
    cwd?: string;
    input?: Buffer;
    stdoutFd?: number;
    allowFailure?: boolean;
  } = {},
) {
  const result = spawnSync(program, commandArgs, {
    cwd: options.cwd,
    input: options.input,
    encoding: options.input ? undefined : "utf8",
    // Direct binary output to disk without decoding or buffering it in Node.
    stdio: ["pipe", options.stdoutFd ?? "pipe", "pipe"],
    maxBuffer: 1024 * 1024 * 512,
  });
  if (result.error && !options.allowFailure) throw result.error;
  if (result.status !== 0 && !options.allowFailure) {
    const message = Buffer.isBuffer(result.stderr)
      ? result.stderr.toString("utf8")
      : result.stderr;
    throw new Error(
      `${program} ${commandArgs.join(" ")} failed${message ? `: ${message.trim()}` : "."}`,
    );
  }
  return result;
}

export function compose(
  cwd: string,
  composeArgs: string[],
  options: { input?: Buffer; stdoutFd?: number; allowFailure?: boolean } = {},
) {
  return run("docker", ["compose", ...composeArgs], { cwd, ...options });
}

export function parseVersion(value: string): number[] {
  return (value.match(/\d+(?:\.\d+)+/)?.[0] ?? "0").split(".").map(Number);
}

export function atLeast(actual: number[], expected: number[]): boolean {
  return expected.every((part, index) =>
    (actual[index] ?? 0) === part
      ? true
      : (actual[index] ?? 0) > part
        ? true
        : expected.slice(0, index).every((item, i) => item === (actual[i] ?? 0))
          ? false
          : true,
  );
}
