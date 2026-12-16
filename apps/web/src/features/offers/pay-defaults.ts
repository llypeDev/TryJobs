/** Only suggest pay when the job and offer use the same unit. */
export function offerPayDefaults(job: {
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  salaryPeriod: string | null;
}) {
  const { salaryMin: min, salaryMax: max, salaryPeriod } = job;
  if ((salaryPeriod !== "annual" && salaryPeriod !== "monthly") || (min === null && max === null)) {
    return { salaryAmount: null, currency: null, salaryPeriod: null, salaryRange: null };
  }
  return {
    salaryAmount: min !== null && max !== null ? Math.round((min + max) / 2) : (max ?? min),
    currency: job.currency,
    salaryPeriod: salaryPeriod as "annual" | "monthly",
    salaryRange: { min, max },
  };
}
