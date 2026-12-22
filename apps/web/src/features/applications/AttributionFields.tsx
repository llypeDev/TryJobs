"use client";

import { ATTRIBUTION_FIELD_PREFIX } from "@/lib/application-attribution";

import { useAttributionCarry } from "./use-attribution-carry";

/**
 * Hidden fields with where the candidate came from: the tracking parameters
 * in the page address (carried here by the career site's links) and, when the
 * candidate landed on the form directly, the external page they came from.
 * Nothing is stored; the values are only sent with the application.
 */
export function AttributionFields() {
  const carry = useAttributionCarry();

  return (
    <>
      {[...new URLSearchParams(carry)].map(([name, value]) => (
        <input key={name} type="hidden" name={`${ATTRIBUTION_FIELD_PREFIX}${name}`} value={value} />
      ))}
    </>
  );
}
