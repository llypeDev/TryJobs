/**
 * Colours of pipeline stages.
 *
 * `job_stages.color` stores the soft hex a recruiter picks in the stage editor.
 * Those values were chosen as backgrounds and are nearly white, so a dot, a bar
 * or a swatch painted with them cannot be seen. Each one has a strong token with
 * a light and a dark version (`--stage-*` in globals.css), and every screen
 * paints a stage through {@link stagePaint}. The stored value does not change,
 * so API clients keep reading the same colour.
 */
export type StageSwatchId =
  | "sky"
  | "lavender"
  | "amber"
  | "mint"
  | "teal"
  | "rose"
  | "pink"
  | "stone";

/**
 * Colours the recruiter can pick. The first six are the ones new jobs start
 * with. `id` names the colour in `labels.pipeline.stageEditor.swatches`.
 */
export const STAGE_SWATCHES: ReadonlyArray<{ value: string; id: StageSwatchId }> = [
  { value: "#E0F2FE", id: "sky" },
  { value: "#F5F3FF", id: "lavender" },
  { value: "#FEF3C7", id: "amber" },
  { value: "#DCFCE7", id: "mint" },
  { value: "#CCFBF1", id: "teal" },
  { value: "#FEE2E2", id: "rose" },
  { value: "#FCE7F3", id: "pink" },
  { value: "#E4E4E7", id: "stone" },
];

const SWATCH_BY_VALUE = new Map(
  STAGE_SWATCHES.map((swatch) => [swatch.value.toLowerCase(), swatch]),
);

/** The palette entry a stored colour matches, or null for no colour or a custom one. */
export function stageSwatch(color: string | null | undefined) {
  return SWATCH_BY_VALUE.get(color?.trim().toLowerCase() ?? "") ?? null;
}

/**
 * The CSS colour that paints a stage. A stage without a colour is a quiet grey.
 * A value from outside the palette (set through the API) is painted as it is.
 */
export function stagePaint(color: string | null | undefined): string {
  const swatch = stageSwatch(color);
  if (swatch) return `var(--stage-${swatch.id})`;
  return color?.trim() || "var(--quiet-mist)";
}
