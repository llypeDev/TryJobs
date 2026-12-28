import type { OrgUnitOption } from "./job-unit";

/** "Company › Branch › Department": tells two units with the same name apart. */
export const orgUnitLabel = (unit: OrgUnitOption) => [...unit.trail, unit.name].join(" › ");
