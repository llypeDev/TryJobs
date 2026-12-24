/**
 * A page of TryJobs as a same-origin absolute path, or null for anything else
 * (`https://evil.test`, `//evil.test`, `/\evil.test`, `javascript:`). Use it
 * before handing the router or a <Link> a target that code did not write, such
 * as one from a query string, a template or a model's answer.
 */
export function internalPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim();
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return null;
  // Browsers treat backslashes as slashes and strip tabs/newlines in URLs.
  if (/[\\\u0000-\u001f\u007f]/.test(candidate)) return null;
  try {
    const base = "http://tryjobs.invalid";
    const parsed = new URL(candidate, base);
    if (parsed.origin !== base) return null;
  } catch {
    return null;
  }
  return candidate;
}

/**
 * Post-login redirect targets come from `?redirect=` on a public page, so they
 * are attacker-controlled. Anything but a page of TryJobs falls back to a safe
 * default.
 */
export function safeRedirectPath(
  value: unknown,
  fallback = "/dashboard",
): string {
  return internalPath(value) ?? fallback;
}
