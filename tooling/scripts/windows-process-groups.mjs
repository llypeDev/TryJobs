// Loaded only in the supervisor test subprocess. Windows has no POSIX
// process groups and child.kill("SIGTERM") forcibly exits without handlers.
// Forward the requested signals over IPC to the matching fixture process.
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";

const groups = new Map();
const { spawn } = childProcess;
childProcess.spawn = (command, args, options) => {
  const child = spawn(command, args, {
    ...options,
    detached: false,
    stdio: ["inherit", "inherit", "inherit", "ipc"],
  });
  if (options.detached) groups.set(-child.pid, child);
  child.once("exit", () => groups.delete(-child.pid));
  return child;
};
const kill = process.kill;
process.kill = (pid, signal) => {
  if (pid >= 0) return kill(pid, signal);
  const child = groups.get(pid);
  if (!child?.connected) return false;
  return signal === "SIGKILL" ? child.kill(signal) : child.send(signal);
};
process.on("message", (signal) => process.emit(signal));
process.channel.unref();
syncBuiltinESMExports();
