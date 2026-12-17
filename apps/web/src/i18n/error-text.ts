import { getTranslations } from "./server";
import { translateErrorText, type ErrorTranslator } from "./error-key";

/** Zod's own wording ("Invalid input: expected string…"), which is never written for the reader. */
const ZOD_DEFAULT_MESSAGE =
  /^(?:Invalid (?:input|option|string|number|key|value)(?::| in |$)|Invalid (?:email address|URL|UUID|GUID|ISO \w+)$|Invalid discriminator|Too (?:small|big): |Unrecognized keys?: )/;

/** A service message in the reader's language, for server actions and the routes the app calls. */
export async function localizeErrorText(message: string): Promise<string> {
  return translateErrorText(message, (await getTranslations("server.errors")) as unknown as ErrorTranslator);
}

/** What to show for a caught error: its own message, translated, or `fallback` when it has none. */
export async function errorText(error: unknown, fallback: string): Promise<string> {
  return error instanceof Error && error.message ? localizeErrorText(error.message) : fallback;
}

/** The text for a Zod issue. `fallback` replaces a missing message and Zod's own English wording. */
export async function issueText(message: string | undefined, fallback: string): Promise<string> {
  return message && !ZOD_DEFAULT_MESSAGE.test(message) ? localizeErrorText(message) : fallback;
}
