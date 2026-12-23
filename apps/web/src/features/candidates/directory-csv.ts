import type { CustomFieldValues } from "@tryjobs/db";

import {
  customFieldValueText,
  sanitizeStoredValues,
  type CustomFieldDefinitionView,
} from "@/features/custom-fields/shared";
import type { ApplicationStatusKey } from "@/features/pipeline/stage-label";

/**
 * The candidate directory as a spreadsheet. The selected rows are exported in
 * the browser and the whole directory on the server; both come through here, so
 * the two files have the same columns, in the language of who exports them.
 */

/** Columns in file order. Each is a key of the `candidates.table` messages. */
const COLUMNS = [
  "fullName",
  "email",
  "phone",
  "location",
  "role",
  "department",
  "stage",
  "status",
  "source",
  "tags",
  "appliedAt",
] as const;

export type DirectoryCsvRow = {
  fullName: string;
  email: string;
  phone: string | null;
  location: string | null;
  role: string | null;
  department: string | null;
  stage: string | null;
  status: ApplicationStatusKey | null;
  source: string | null;
  tags: string[];
  appliedAt: Date | null;
  customFields?: CustomFieldValues;
};

export type DirectoryCsvLabels = {
  column: (key: (typeof COLUMNS)[number]) => string;
  stage: (name: string) => string;
  status: (status: ApplicationStatusKey) => string;
  source: (source: string) => string;
  yes: string;
  no: string;
};

export function directoryCsv(
  rows: readonly DirectoryCsvRow[],
  /** One extra column each, archived ones included: their values are still stored. */
  customFields: readonly CustomFieldDefinitionView[],
  labels: DirectoryCsvLabels,
): string[][] {
  return [
    [...COLUMNS.map(labels.column), ...customFields.map((definition) => definition.label)],
    ...rows.map((row) => {
      const customValues = sanitizeStoredValues(row.customFields);
      return [
        row.fullName,
        row.email,
        row.phone ?? "",
        row.location ?? "",
        row.role ?? "",
        row.department ?? "",
        row.stage ? labels.stage(row.stage) : "",
        row.status ? labels.status(row.status) : "",
        row.source ? labels.source(row.source) : "",
        row.tags.join("; "),
        row.appliedAt ? row.appliedAt.toISOString().slice(0, 10) : "",
        ...customFields.map((definition) =>
          customFieldValueText(definition, customValues[definition.key], labels),
        ),
      ];
    }),
  ];
}
