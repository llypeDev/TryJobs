import { describe, expect, it } from "vitest";

import type { Invitee } from "@/features/org-chart/invitees-shared";

import type { InviteFileRow } from "./invite-csv";
import { inviteProblems, inviteRow, isBlankRow, rowsFromFile, withRows } from "./invite-rows";

const person = (id: string, more: Partial<Invitee> = {}): Invitee => ({
  id,
  employeeNumber: id,
  name: `${id} Example`,
  jobTitle: "Store Manager",
  place: ["Store 1"],
  email: null,
  role: "manager",
  taken: null,
  ...more,
});
const fileRow = (more: Partial<InviteFileRow>): InviteFileRow => ({
  email: "",
  role: null,
  employeeNumber: null,
  ...more,
});

describe("the list of people to invite", () => {
  it("says what keeps each row from being sent", () => {
    const rows = [
      inviteRow(),
      inviteRow({ email: "ana@example.test" }),
      inviteRow({ email: "ana@example" }),
      inviteRow({ person: person("7") }),
      inviteRow({ email: "luis@example.test", unknownNumber: "99" }),
      inviteRow({ email: " Rosa@example.test " }),
      inviteRow({ email: "rosa@example.test", person: person("8") }),
    ];
    const problems = inviteProblems(rows);
    expect(rows.map((row) => problems.get(row.id) ?? null)).toEqual([
      null,
      null,
      "emailInvalid",
      "emailMissing",
      "unknownNumber",
      // Both, so that neither is sent before someone says whose address it is.
      "emailRepeated",
      "emailRepeated",
    ]);
  });

  it("replaces the blank row an empty list starts with, and nothing else", () => {
    const added = [inviteRow({ email: "ana@example.test" })];
    expect(withRows([inviteRow()], added, 1)).toEqual(added);
    expect(withRows([inviteRow()], [], 1)).toHaveLength(1);
    const typed = inviteRow({ email: "luis" });
    expect(withRows([typed], added, 1)).toEqual([typed, ...added]);
    expect(isBlankRow(inviteRow({ person: person("7") }))).toBe(false);
  });

  it("puts new people below the rows on screen, not at the end of a list cut short", () => {
    const rows = ["ana", "luis", "rosa"].map((name) => inviteRow({ email: `${name}@example.test` }));
    const added = [inviteRow({ email: "ines@example.test" })];
    expect(withRows(rows, added, 2)).toEqual([rows[0], rows[1], ...added, rows[2]]);
  });
});

describe("rowsFromFile", () => {
  const options = {
    listed: [],
    people: new Map([
      ["1", person("1")],
      ["2", person("2", { email: "Two@example.test" })],
      ["3", person("3", { taken: "member" })],
      ["4", person("4", { taken: "invited" })],
      ["5", person("5", { role: "gone" })],
    ]),
    roles: new Set(["manager", "viewer"]),
    defaultRole: "viewer",
  };

  it("ties each row to the person with that employee number, their address and role included", () => {
    const { rows } = rowsFromFile(
      [
        fileRow({ employeeNumber: "1", email: "one@example.test" }),
        fileRow({ employeeNumber: "2" }),
        fileRow({ employeeNumber: "5", email: "five@example.test" }),
        fileRow({ email: "guest@example.test" }),
      ],
      options,
    );
    expect(rows.map((row) => [row.email, row.role, row.person?.id ?? null])).toEqual([
      ["one@example.test", "manager", "1"],
      ["two@example.test", "manager", "2"],
      // Their job title suggests a role nobody can be invited to here.
      ["five@example.test", "viewer", "5"],
      ["guest@example.test", "viewer", null],
    ]);
  });

  it("obeys the role the row names, even one it does not know", () => {
    const { rows } = rowsFromFile(
      [
        fileRow({ employeeNumber: "1", email: "one@example.test", role: "viewer" }),
        fileRow({ employeeNumber: "2", role: "" }),
      ],
      options,
    );
    expect(rows.map((row) => [row.person?.id, row.role])).toEqual([
      ["2", ""],
      ["1", "viewer"],
    ]);
  });

  it("leaves out, and counts, whoever has an account, an invitation or no address", () => {
    const result = rowsFromFile(
      [
        fileRow({ employeeNumber: "1" }),
        fileRow({ employeeNumber: "3", email: "three@example.test" }),
        fileRow({ employeeNumber: "4", email: "four@example.test" }),
      ],
      options,
    );
    expect(result).toEqual({ rows: [], taken: 2, noEmail: 1 });
  });

  it("puts what needs attention first", () => {
    const { rows } = rowsFromFile(
      [
        fileRow({ employeeNumber: "1", email: "one@example.test" }),
        fileRow({ employeeNumber: "99", email: "nobody@example.test" }),
        fileRow({ employeeNumber: "2", email: "two@example" }),
      ],
      options,
    );
    expect(rows.map((row) => [row.email, row.unknownNumber])).toEqual([
      ["nobody@example.test", "99"],
      ["two@example", null],
      ["one@example.test", null],
    ]);
  });

  it("adds nobody twice", () => {
    const listed = [
      inviteRow({ email: "guest@example.test" }),
      inviteRow({ email: "one@example.test", person: person("1") }),
    ];
    const { rows } = rowsFromFile(
      [
        fileRow({ email: "guest@example.test" }),
        fileRow({ employeeNumber: "1", email: "other@example.test" }),
        fileRow({ email: "new@example.test" }),
        fileRow({ email: "new@example.test" }),
        // Someone else with an address that is on the list: for a person to sort out.
        fileRow({ employeeNumber: "2", email: "one@example.test" }),
      ],
      { ...options, listed },
    );
    expect(rows.map((row) => [row.email, row.person?.id ?? null])).toEqual([
      ["one@example.test", "2"],
      ["new@example.test", null],
    ]);
  });

  it("goes by the address alone where there is no org chart", () => {
    const { rows, noEmail } = rowsFromFile(
      [
        fileRow({ employeeNumber: "1", email: "one@example.test" }),
        fileRow({ employeeNumber: "2" }),
      ],
      { ...options, people: null },
    );
    expect(rows).toMatchObject([
      { email: "one@example.test", role: "viewer", person: null, unknownNumber: null },
    ]);
    expect(noEmail).toBe(1);
  });
});
