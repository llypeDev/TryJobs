import { Fragment } from "react";

/**
 * An e-mail address for a narrow column. When it does not fit on one line it
 * breaks after the @ or a dot, not in the middle of a word. Pair it with
 * `break-words` on the parent for a single part longer than the line.
 */
export function EmailText({ value }: { value: string }) {
  return (value.match(/[^@.]*[@.]|[^@.]+/g) ?? [value]).map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}
