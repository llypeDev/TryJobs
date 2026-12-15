/**
 * Purpose-specific HKDF subkeys. The implementation lives in `@tryjobs/auth` so
 * the auth package and the web app derive byte-identical keys.
 */
export { deriveSubkey, deriveSubkeyBytes } from "@tryjobs/auth/derive-subkey";
