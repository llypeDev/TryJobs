/** Education levels the resume reader recognizes. Each has a label under `labels.candidates.educationLevels`. */
type EducationLevelId = "phd" | "masters" | "bachelors" | "associate" | "highSchool";

const LEVEL_BY_STORED_LABEL: Readonly<Record<string, EducationLevelId>> = {
  PhD: "phd",
  "Master's degree": "masters",
  "Bachelor's degree": "bachelors",
  "Associate degree": "associate",
  "High school": "highSchool",
};

/** A recognized level is stored in English and shown in the reader's language. Other text is shown as it is. */
export function educationLevelLabel(stored: string, t: (key: EducationLevelId) => string): string {
  const id = LEVEL_BY_STORED_LABEL[stored];
  return id ? t(id) : stored;
}
