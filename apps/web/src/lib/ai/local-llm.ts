/** True when the operator opted in to local / LAN model servers (TRYJOBS_ALLOW_LOCAL_LLM=1). */
export function isLocalLlmAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TRYJOBS_ALLOW_LOCAL_LLM === "1";
}
