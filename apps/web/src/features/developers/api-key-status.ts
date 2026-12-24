/**
 * Whether an API key still works. Mirrors the checks `authenticateApiKey` runs
 * on every request, in the same order, so the settings screen never shows as
 * active a key the API refuses. No server-only imports: the screen uses it too.
 */
export type ApiKeyStatus =
  | "active"
  | "revoked"
  | "expired"
  /** Its creator was removed or suspended; a secret key acts for them. */
  | "creator_left";

export function apiKeyStatus(
  key: { type: string; revokedAt: Date | null; expiresAt: Date | null },
  creatorIsActive: boolean,
  now = new Date(),
): ApiKeyStatus {
  if (key.revokedAt) return "revoked";
  if (key.expiresAt && key.expiresAt.getTime() <= now.getTime()) return "expired";
  return key.type === "publishable" || creatorIsActive ? "active" : "creator_left";
}

/** The first key the embed widget can use: public, working and able to list jobs. */
export function findWidgetKey<
  Key extends { type: string; status: ApiKeyStatus; scopes: string[] },
>(keys: Key[]): Key | undefined {
  return keys.find(
    (key) =>
      key.type === "publishable" &&
      key.status === "active" &&
      key.scopes.includes("jobs:read"),
  );
}
