/**
 * The label a provider panel shows. A healthy integration keeps the label its
 * configuration gives (Connected, or Disabled for a switched-off integration).
 * Any other state is shown from the health model, so a panel never reads
 * Connected beside a reconnect notice.
 */

import type { IntegrationHealthView } from "./model";

export function providerStatusLabel(
  health: Pick<IntegrationHealthView, "state"> | null | undefined,
  configuredLabel: string,
  /** Translator for `features.integrations.integrationHealthNotice.states`. */
  t: (key: IntegrationHealthView["state"]) => string,
): string {
  if (!health || health.state === "connected") return configuredLabel;
  return t(health.state);
}

/** Pill tone for a provider panel: attention states use the warning tone. */
export function providerStatusTone<T extends string>(
  health: Pick<IntegrationHealthView, "state"> | null | undefined,
  configuredTone: T,
): T | "warning" {
  if (!health || health.state === "connected") return configuredTone;
  if (health.state === "not_connected") return configuredTone;
  return "warning";
}
