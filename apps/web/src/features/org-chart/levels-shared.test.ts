import { describe, expect, it } from "vitest";

import ptBR from "../../../messages/pt-BR.json";

import {
  ORG_LEVEL_LIMIT,
  SUGGESTED_ORG_LEVELS,
  hasRepeatedLevelName,
  normalizeJobTitle,
  orgLevelId,
  orgLevelMatcher,
  orgLevelsSchema,
  sortByOrgLevel,
} from "./levels-shared";

const level = (...titles: string[]) => ({ titles });

describe("job titles", () => {
  it("compares titles by what they say, not by how they are typed", () => {
    expect(normalizeJobTitle("  GERENTE   DE  OPERAÇÕES ")).toBe("gerente de operacoes");
    expect(normalizeJobTitle("Vice-Presidente")).toBe(normalizeJobTitle("VICE PRESIDENTE"));
    expect(normalizeJobTitle("Gerente CD1 – AA")).toBe("gerente cd1 aa");
  });
});

describe("placing a job title on a level", () => {
  it("matches a title in full, or what the wildcard leaves open", () => {
    const at = orgLevelMatcher([
      level("Presidente"),
      level("gerente regional*"),
      level("*financeiro"),
      level("gerente*cd*"),
    ]);
    expect(at("PRESIDENTE")).toBe(0);
    expect(at("Presidente do Conselho")).toBeNull();
    expect(at("Gerente Regional")).toBe(1);
    expect(at("GERENTE REGIONAL SUL")).toBe(1);
    expect(at("Diretor Administrativo e Financeiro")).toBe(2);
    expect(at("Gerente CD I")).toBe(3);
    expect(at("Gerente de CD")).toBe(3);
    expect(at("Consultor de Vendas")).toBeNull();
    expect(at("")).toBeNull();
    expect(at(null)).toBeNull();
  });

  it("gives a title that fits several levels to the most specific rule, whatever the order", () => {
    const broadFirst = orgLevelMatcher([level("gerente*"), level("gerente trainee*"), level("Gerente")]);
    expect(broadFirst("Gerente de Projetos")).toBe(0);
    expect(broadFirst("Gerente Trainee")).toBe(1);
    expect(broadFirst("GERENTE")).toBe(2);
    // Just as specific: the level higher up keeps it.
    expect(orgLevelMatcher([level("*a"), level("b*")])("banana")).toBe(0);
    expect(orgLevelMatcher([level("Gerente"), level("gerente")])("gerente")).toBe(0);
  });

  it("does not let the ends of a rule share letters", () => {
    expect(orgLevelMatcher([level("abc*cba")])("abcba")).toBeNull();
    expect(orgLevelMatcher([level("abc*cba")])("abccba")).toBe(0);
    expect(orgLevelMatcher([level("a*b*c")])("a c b")).toBeNull();
  });

  it("reads a space next to a wildcard as no difference, and * alone as anyone with a title", () => {
    const at = orgLevelMatcher([level("gerente regional *"), level("**")]);
    expect(at("Gerente Regional")).toBe(0);
    expect(at("Auxiliar")).toBe(1);
    expect(at(null)).toBeNull();
  });

  it("stays quick with a rule made to be slow", () => {
    const rule = `${"*a".repeat(50)}*b`;
    expect(orgLevelMatcher([level(rule)])("a".repeat(5000))).toBeNull();
  });
});

describe("suggested levels", () => {
  const at = orgLevelMatcher(SUGGESTED_ORG_LEVELS);
  const placed = (title: string) => {
    const index = at(title);
    return index === null ? null : SUGGESTED_ORG_LEVELS[index]!.id;
  };

  it("puts the company in order from the presidency down", () => {
    const titles = [
      "PRESIDENTE",
      "DIRETORA DE OPERAÇÕES",
      "GERENTE GERAL DE LOGÍSTICA",
      "GERENTE DE CD",
      "GERENTE DISTRITAL DE VAREJO",
      "GERENTE REGIONAL",
      "GERENTE",
      "COORDENADOR DE ESTOQUE",
      "SUPERVISORA DE ARMAZENAGEM",
    ];
    expect(titles.map(placed)).toEqual(SUGGESTED_ORG_LEVELS.map((item) => item.id));
  });

  it("tells a distribution center's manager from the others", () => {
    expect(placed("Gerente CD I")).toBe("distribution-centers");
    expect(placed("Gerente de Centro de Distribuição")).toBe("distribution-centers");
    expect(placed("Gerente Geral de CD")).toBe("general-management");
    expect(placed("Gerente de Categoria")).toBe("management");
    expect(placed("Consultor de Vendas")).toBeNull();
  });

  it("has a name for each one", () => {
    const names: Record<string, string> = ptBR.pages.dashboardOrgChart.levels.suggested;
    expect(Object.keys(names)).toEqual(SUGGESTED_ORG_LEVELS.map((item) => item.id));
  });
});

describe("sorting people by level", () => {
  it("keeps the order people came in within a level, and puts the rest last", () => {
    const people = [
      { name: "Ana", jobTitle: "Consultora" },
      { name: "Bia", jobTitle: "Gerente" },
      { name: "Caio", jobTitle: null },
      { name: "Davi", jobTitle: "Diretor" },
      { name: "Eva", jobTitle: "Gerente" },
    ];
    const sorted = sortByOrgLevel(people, [level("diretor*"), level("gerente*")]);
    expect(sorted.map((person) => person.name)).toEqual(["Davi", "Bia", "Eva", "Ana", "Caio"]);
  });
});

describe("what can be saved", () => {
  const valid = { id: "board", name: " Board ", titles: ["Director*"] };

  it("trims names and drops a job title written twice", () => {
    expect(
      orgLevelsSchema.parse([{ ...valid, titles: ["Director*", " DIRECTOR * ", "Chief-of-Staff"] }]),
    ).toEqual([{ id: "board", name: "Board", titles: ["Director*", "Chief-of-Staff"] }]);
  });

  it("refuses a level with no name, no job title or an id already used", () => {
    expect(orgLevelsSchema.safeParse([{ ...valid, name: " " }]).success).toBe(false);
    expect(orgLevelsSchema.safeParse([{ ...valid, titles: [] }]).success).toBe(false);
    expect(orgLevelsSchema.safeParse([{ ...valid, titles: [" - "] }]).success).toBe(false);
    expect(orgLevelsSchema.safeParse([{ ...valid, id: "Board/1" }]).success).toBe(false);
    expect(orgLevelsSchema.safeParse([valid, { ...valid, name: "Other" }]).success).toBe(false);
  });

  it("takes an empty list, and no more levels than the limit", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ ...valid, id: `l${index}`, name: `L${index}` }));
    expect(orgLevelsSchema.safeParse([]).success).toBe(true);
    expect(orgLevelsSchema.safeParse(many(ORG_LEVEL_LIMIT)).success).toBe(true);
    expect(orgLevelsSchema.safeParse(many(ORG_LEVEL_LIMIT + 1)).success).toBe(false);
  });

  it("sees one name in two spellings", () => {
    expect(hasRepeatedLevelName([{ name: "Gerência" }, { name: "GERENCIA" }])).toBe(true);
    expect(hasRepeatedLevelName([{ name: "Gerência" }, { name: "Gerência geral" }])).toBe(false);
  });
});

describe("a level id from the address", () => {
  it("accepts ids and nothing else", () => {
    expect(orgLevelId("general-management")).toBe("general-management");
    expect(orgLevelId("9f1c2b3a-0000-4000-8000-000000000000")).toBe(
      "9f1c2b3a-0000-4000-8000-000000000000",
    );
    expect(orgLevelId("' or 1=1")).toBeNull();
    expect(orgLevelId(["board"])).toBeNull();
    expect(orgLevelId(undefined)).toBeNull();
  });
});
