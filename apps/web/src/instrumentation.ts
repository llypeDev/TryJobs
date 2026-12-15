export async function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.NEXT_PHASE === "phase-production-build"
  ) {
    return;
  }

  const {
    formatConfigError,
    loadTryJobsConfig,
    validateRuntimeFilesystem,
  } = await import("@tryjobs/config");
  try {
    const config = loadTryJobsConfig();
    await validateRuntimeFilesystem(config);
  } catch (error) {
    throw new Error(`Invalid TryJobs runtime configuration:\n${formatConfigError(error)}`);
  }
}
