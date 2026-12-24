import { execFileSync } from "node:child_process";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { ICONS, searchIcons } from "./icon-catalog";

const names = Object.values(ICONS).flat().map((entry) => entry.name);

describe("icon catalog", () => {
  it("lists only icons the product uses, once each", () => {
    const web = path.resolve(import.meta.dirname, "../../../web/src");
    const source = execFileSync("git", ["grep", "-hoE", "\\b[A-Z][A-Za-z0-9]+\\b", "--", "*.tsx"], { cwd: web, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const used = new Set(source.split("\n"));
    expect(names.filter((name) => !used.has(name) && !used.has(`${name}Icon`))).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("finds by meaning, without accents and in any order", () => {
    const found = (query: string) => searchIcons(query).flatMap(([, entries]) => entries.map((entry) => entry.name));
    expect(found("lixeira")).toEqual(["Trash2"]);
    expect(found("CURRICULO")).toContain("FileText");
    expect(found("entrevista marcar")).toEqual(["CalendarPlus"]);
    expect(found("")).toHaveLength(names.length);
    expect(found("dinossauro")).toEqual([]);
  });
});
