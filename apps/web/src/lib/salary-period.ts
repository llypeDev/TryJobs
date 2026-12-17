import { defaultSalaryPeriod } from "@tryjobs/config/regional-defaults";

/**
 * The pay period a form starts with. Pay saved without a period is shown per
 * year everywhere, so editing it must not turn a yearly amount into a monthly one.
 */
export function initialSalaryPeriod<Period extends string>(
  saved: Period | null | undefined,
  hasAmount: boolean,
): Period | "annual" | typeof defaultSalaryPeriod {
  return saved ?? (hasAmount ? "annual" : defaultSalaryPeriod);
}
