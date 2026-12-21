import { describe, expect, it } from "vitest";

import { planOrgSnapshot } from "./snapshot";

function plan(input: unknown) {
  const result = planOrgSnapshot(input);
  if (!result.ok) throw new Error(`expected a plan, got ${result.error.code}`);
  return result.plan;
}

describe("planOrgSnapshot", () => {
  it("orders units parents first, whatever the order of the file", () => {
    const { units } = plan({
      units: [
        { id: "1.01.02", parentId: "1.01", name: "Sales" },
        { id: "1.01", parentId: "1", name: "Store 1", kind: "branch" },
        { id: "1", name: "Acme" },
      ],
      people: [],
    });
    expect(units.map((unit) => unit.externalId)).toEqual(["1", "1.01", "1.01.02"]);
  });

  it("defaults the kind to company for a root and department below it", () => {
    const { units } = plan({
      units: [
        { id: "1", name: "Acme" },
        { id: "1.01", parentId: "1", name: "Store 1" },
        { id: "1.02", parentId: "1", name: "Store 2", kind: "branch" },
      ],
      people: [],
    });
    expect(units.map((unit) => unit.kind)).toEqual(["company", "department", "branch"]);
  });

  it("trims text, drops blanks and lower-cases email", () => {
    const { people } = plan({
      units: [],
      people: [
        {
          id: " 100 ",
          name: "  Ada Example ",
          jobTitle: "  ",
          email: " Ada@Example.COM ",
          managerId: "",
        },
      ],
    });
    expect(people).toEqual([
      {
        externalId: "100",
        name: "Ada Example",
        jobTitle: null,
        email: "ada@example.com",
        unitExternalId: null,
        managerExternalId: null,
      },
    ]);
  });

  it("drops a reference to a missing unit, parent or manager and counts it", () => {
    const { units, people, warnings } = plan({
      units: [{ id: "1.01", parentId: "9", name: "Store 1" }],
      people: [
        { id: "100", name: "Ada Example", unitId: "7", managerId: "999" },
        { id: "101", name: "Bo Example", unitId: "1.01", managerId: "100" },
      ],
    });
    expect(units[0]?.parentExternalId).toBeNull();
    expect(people[0]).toMatchObject({ unitExternalId: null, managerExternalId: null });
    expect(people[1]).toMatchObject({ unitExternalId: "1.01", managerExternalId: "100" });
    expect(warnings).toEqual({
      unit_parent_not_found: 1,
      person_unit_not_found: 1,
      manager_not_found: 1,
    });
  });

  it("makes a person who is their own manager a root", () => {
    const { people, warnings } = plan({
      units: [],
      people: [{ id: "100", name: "Ada Example", managerId: "100" }],
    });
    expect(people[0]?.managerExternalId).toBeNull();
    expect(warnings).toEqual({ manager_is_self: 1 });
  });

  it("breaks a reporting loop at one link and keeps the rest of the chain", () => {
    const { people, warnings } = plan({
      units: [],
      people: [
        { id: "c", name: "Cy Example", managerId: "a" },
        { id: "a", name: "Ada Example", managerId: "b" },
        { id: "b", name: "Bo Example", managerId: "c" },
        { id: "d", name: "Di Example", managerId: "c" },
      ],
    });
    const managers = Object.fromEntries(
      people.map((person) => [person.externalId, person.managerExternalId]),
    );
    expect(warnings).toEqual({ manager_cycle: 1 });
    expect(managers).toEqual({ a: null, b: "c", c: "a", d: "c" });
  });

  it("breaks the same link whatever the order of the file", () => {
    const rows = [
      { id: "a", name: "Ada Example", managerId: "b" },
      { id: "b", name: "Bo Example", managerId: "a" },
    ];
    const forward = plan({ units: [], people: rows }).people;
    const backward = plan({ units: [], people: [...rows].reverse() }).people;
    const roots = (people: typeof forward) =>
      people.filter((person) => person.managerExternalId === null).map((p) => p.externalId);
    expect(roots(forward)).toEqual(["a"]);
    expect(roots(backward)).toEqual(["a"]);
  });

  it("breaks a loop between units", () => {
    const { units, warnings } = plan({
      units: [
        { id: "1", parentId: "2", name: "One" },
        { id: "2", parentId: "1", name: "Two" },
        { id: "3", parentId: "2", name: "Three" },
      ],
      people: [],
    });
    expect(warnings).toEqual({ unit_cycle: 1 });
    expect(units.map((unit) => [unit.externalId, unit.parentExternalId])).toEqual([
      ["1", null],
      ["2", "1"],
      ["3", "2"],
    ]);
  });

  it("refuses duplicate ids", () => {
    expect(
      planOrgSnapshot({
        units: [
          { id: "1", name: "Acme" },
          { id: "1", name: "Acme again" },
        ],
        people: [],
      }),
    ).toEqual({ ok: false, error: { code: "duplicate_unit_id", detail: "1" } });
    expect(
      planOrgSnapshot({
        units: [],
        people: [
          { id: "100", name: "Ada Example" },
          { id: "100", name: "Bo Example" },
        ],
      }),
    ).toEqual({ ok: false, error: { code: "duplicate_person_id", detail: "100" } });
  });

  it("refuses an empty load and a malformed one", () => {
    expect(planOrgSnapshot({ units: [], people: [] })).toEqual({
      ok: false,
      error: { code: "empty" },
    });
    const malformed = planOrgSnapshot({ units: [{ id: "1" }], people: [] });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.error.code).toBe("invalid");
      expect(malformed.error).toHaveProperty("detail");
    }
    expect(planOrgSnapshot("nope").ok).toBe(false);
  });

  it("handles a chain deeper than the call stack would allow", () => {
    const depth = 20_000;
    const units = Array.from({ length: depth }, (_, index) => ({
      id: `u${index}`,
      parentId: index === 0 ? null : `u${index - 1}`,
      name: `Unit ${index}`,
    }));
    const { units: planned } = plan({ units: units.reverse(), people: [] });
    expect(planned[0]?.externalId).toBe("u0");
    expect(planned.at(-1)?.externalId).toBe(`u${depth - 1}`);
  });
});
