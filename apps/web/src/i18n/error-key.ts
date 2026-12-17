/**
 * Services throw errors in English: the REST API, the MCP tools, the logs and
 * the tests read them as they are. The app shows the same errors to people, in
 * their language, through the `server.errors` catalog.
 *
 * The catalog key comes from the English text itself, so translating one more
 * message only takes a new catalog entry. Text in double quotes or backticks
 * and numbers become the values `q1`, `q2`… and `n1`, `n2`…, which lets one
 * entry cover "At most 5 ranges per day." whatever the limit is.
 */
const MAX_KEY_LENGTH = 96;

type ErrorMessageValues = Record<string, string>;

export type ErrorTranslator = {
  (key: string, values?: ErrorMessageValues): string;
  has?: (key: string) => boolean;
};

export function errorMessageKey(message: string): { key: string; values: ErrorMessageValues } {
  const values: ErrorMessageValues = {};
  let quoted = 0;
  let numbers = 0;
  const key = message
    .replace(/"([^"]*)"|`([^`]*)`/g, (_match, double?: string, tick?: string) => {
      values[`q${++quoted}`] = double ?? tick ?? "";
      return " q ";
    })
    .replace(/\d+/g, (match) => {
      values[`n${++numbers}`] = match;
      return " n ";
    })
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z]+/g, "_")
    .slice(0, MAX_KEY_LENGTH)
    .replace(/^_+|_+$/g, "");
  return { key, values };
}

/** The message in the translator's language, or null when the catalog does not know it. */
export function knownErrorText(message: string, t: ErrorTranslator): string | null {
  const { key, values } = errorMessageKey(message);
  return key && t.has?.(key) ? t(key, values) : null;
}

/** The message in the translator's language, or the message itself. Text that is already translated passes through. */
export function translateErrorText(message: string, t: ErrorTranslator): string {
  return knownErrorText(message, t) ?? message;
}
