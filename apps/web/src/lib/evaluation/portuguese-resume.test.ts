import { describe, expect, it } from "vitest";

import { findDateRange, parseResumeFacts } from "./ats-parser";
import { portugueseFixtures } from "./benchmark/corpus-pt";
import { BENCHMARK_CORPUS, BENCHMARK_REFERENCE_DATE } from "./benchmark/corpus";
import { evaluateFixture } from "./benchmark/metrics";
import { extractImpactMetrics } from "./impact/metric-extractor";
import { createTermReader, isPortugueseText } from "./language";
import {
  classifyPortugueseEducation,
  detectPortugueseSection,
  expandPortugueseDates,
  parsePortugueseDuration,
  portugueseEducationRequirement,
  portugueseTenureMonths,
} from "./portuguese-resume";
import { evaluateCandidateWithRules } from "./rules";
import { extractSeniority, normalizeJobTitle } from "./taxonomy/occupation-concepts";
import { matchSkillConceptsInText } from "./taxonomy/skill-concepts";

const REF = "2026-01-15";
const PORTUGUESE = "Profissional com experiência em vendas e atendimento ao cliente. Formação em administração.";

/** A minimal Portuguese resume around one part under test. */
function resume(part: string): string {
  return `Fulana Exemplo\n\nRESUMO\n${PORTUGUESE}\n\n${part}\n`;
}

function jobs(experience: string) {
  return parseResumeFacts(resume(`EXPERIÊNCIA PROFISSIONAL\n${experience}`), REF).workHistory;
}

function education(lines: string) {
  return parseResumeFacts(resume(`FORMAÇÃO ACADÊMICA\n${lines}`), REF);
}

describe("Portuguese benchmark fixtures", () => {
  for (const fixture of portugueseFixtures) {
    it(`reads ${fixture.id} exactly`, () => {
      const report = evaluateFixture(fixture, BENCHMARK_REFERENCE_DATE);
      expect(report.criterionResults.filter((item) => !item.correct)).toEqual([]);
      expect(report).toMatchObject({
        positionPrecision: 1,
        positionRecall: 1,
        timelineMonthsActual: fixture.gold.timelineMonths,
        skillRecall: 1,
      });
      const facts = parseResumeFacts(fixture.resumeText, BENCHMARK_REFERENCE_DATE);
      expect(facts.workHistory.map(({ title, company }) => ({ title, company }))).toEqual(
        fixture.gold.positions.map(({ title, company }) => ({ title, company })),
      );
    });
  }
});

describe("isPortugueseText", () => {
  it("tells every fixture's language apart", () => {
    for (const fixture of BENCHMARK_CORPUS) {
      expect(isPortugueseText(fixture.resumeText), fixture.id).toBe(fixture.tags.includes("lang:pt"));
    }
  });

  it("is not fooled by addresses or surnames in an English resume", () => {
    expect(
      isPortugueseText(
        "Maria da Silva e Souza\nmaria@example.com www.example.com\nSoftware engineer with experience in the cloud. Education: University of Example.",
      ),
    ).toBe(false);
  });
});

describe("section headings", () => {
  it.each([
    ["EXPERIÊNCIA PROFISSIONAL", "experience"],
    ["Experiencias profissionais:", "experience"],
    ["Histórico Profissional", "experience"],
    ["Formação", "education"],
    ["Formação acadêmica e complementar", "education"],
    ["ESCOLARIDADE", "education"],
    ["Competências e habilidades", "skills"],
    ["Qualificações", "skills"],
    ["Informática", "skills"],
    ["Objetivo", "summary"],
    ["Cursos e certificações", "certifications"],
    ["Formação complementar", "certifications"],
    ["Línguas", "languages"],
  ])("%s", (line, section) => {
    expect(detectPortugueseSection(line)).toBe(section);
  });

  it.each(["Experiência em vendas no varejo", "Formação de equipes", "Curso de Excel avançado", "Conhecimento de mercado"])(
    "leaves content alone: %s",
    (line) => {
      expect(detectPortugueseSection(line)).toBeNull();
    },
  );
});

describe("dates", () => {
  it.each([
    ["jan/2020 - mar/2022", 1, 2020, 3, 2022],
    ["01/03/2018 a 15/05/2021", 3, 2018, 5, 2021],
    ["15 de março de 2018 até 2 de maio de 2021", 3, 2018, 5, 2021],
    ["03/18 a 05/21", 3, 2018, 5, 2021],
    ["jan/98 até dez/01", 1, 1998, 12, 2001],
    ["Admissão: 03/2018 - Saída: 05/2021", 3, 2018, 5, 2021],
  ])("%s", (text, startMonth, startYear, endMonth, endYear) => {
    const range = findDateRange(expandPortugueseDates(text));
    expect(range?.start).toEqual({ year: startYear, month: startMonth });
    expect(range?.end).toEqual({ year: endYear, month: endMonth });
  });

  it.each(["até o momento", "- o momento", "até os dias atuais", "até a presente data", "a atual", "- Atualmente"])(
    "reads '03/2020 %s' as current",
    (end) => {
      expect(findDateRange(`03/2020 ${end}`)?.end).toBe("present");
    },
  );

  it("reads durations written without dates", () => {
    expect(parsePortugueseDuration("2 anos e 3 meses")).toBe(27);
    expect(parsePortugueseDuration("8 meses")).toBe(8);
    expect(parsePortugueseDuration("vendas em 2 anos")).toBeNull();
  });
});

describe("jobs", () => {
  it.each([
    ["Vendedor - Lojas Exemplo - 01/2018 a 01/2020", "Vendedor", "Lojas Exemplo"],
    ["Lojas Exemplo | Vendedor | 01/2018 a 01/2020", "Vendedor", "Lojas Exemplo"],
    ["Vendedor na Lojas Exemplo (01/2018 a 01/2020)", "Vendedor", "Lojas Exemplo"],
    ["01/2018 a 01/2020 - Lojas Exemplo - Vendedor", "Vendedor", "Lojas Exemplo"],
    ["Lojas Quero-Teste\nVendedor\n01/2018 a 01/2020", "Vendedor", "Lojas Quero-Teste"],
    ["Vendedor - Lojas Exemplo\n01/2018 a 01/2020 (2 anos)", "Vendedor", "Lojas Exemplo"],
    ["Cargo: Vendedor\nEmpresa: Lojas Exemplo\nPeríodo: 01/2018 a 01/2020", "Vendedor", "Lojas Exemplo"],
    ["Empresa: Lojas Exemplo | Cargo: Vendedor | Período: 01/2018 a 01/2020", "Vendedor", "Lojas Exemplo"],
    ["Lojas Exemplo (01/2018 a 01/2020)\nCargo: Vendedor", "Vendedor", "Lojas Exemplo"],
  ])("%j", (text, title, company) => {
    const found = jobs(`${text}\n• Atendimento ao público na loja`);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ title, company, startYear: 2018, endYear: 2020, durationMonths: 24 });
    expect(found[0]!.achievements.map((item) => item.text)).toContain("Atendimento ao público na loja");
  });

  it("keeps tasks written without bullets inside the job they describe", () => {
    const found = jobs(
      "Vendedor - Lojas Exemplo - 2018 a 2020\nAtendimento ao cliente, vendas e organização\nVendas cresceram 20% em 2019\nPorto Alegre, RS",
    );
    expect(found).toHaveLength(1);
    expect(found[0]!.achievements).toHaveLength(3);
  });

  it("counts a promotion at the same employer as a second job there", () => {
    const found = jobs(
      "Empresa: Lojas Exemplo\nCargo: Vendedor\nPeríodo: 2016 a 2018\nAtividades: vendas no balcão\nCargo: Gerente de loja\nPeríodo: 2018 a 2020",
    );
    expect(found.map((job) => [job.title, job.company, job.durationMonths])).toEqual([
      ["Vendedor", "Lojas Exemplo", 24],
      ["Gerente de loja", "Lojas Exemplo", 24],
    ]);
  });

  it("reads a resume typed in capitals, without accents, with a duration instead of dates", () => {
    const facts = parseResumeFacts(
      resume(
        "EXPERIENCIAS PROFISSIONAIS\nESCRITORIO MODELO LTDA\nAUXILIAR ADMINISTRATIVO\nPERIODO: 10/01/2020 A 20/12/2023\nATIVIDADES: CONTROLE DE PLANILHAS\n\nPADARIA EXEMPLO\nATENDENTE\nPERIODO: 2 ANOS E 6 MESES",
      ),
      REF,
    );
    expect(facts.workHistory.map((job) => [job.title, job.company, job.durationMonths])).toEqual([
      ["AUXILIAR ADMINISTRATIVO", "ESCRITORIO MODELO LTDA", 47],
      ["ATENDENTE", "PADARIA EXEMPLO", 30],
    ]);
    expect(facts.totalWorkDurationMonths).toBe(77);
    expect(facts.workHistory[0]!.achievements.map((item) => item.text)).toEqual(["CONTROLE DE PLANILHAS"]);
  });

  it("uses stated experience only when there is no work history", () => {
    const facts = parseResumeFacts(resume("SOBRE MIM\nTenho 5 anos de experiência em vendas."), REF);
    expect(facts.totalExperienceYears).toBe(5);
  });
});

describe("education", () => {
  it.each([
    ["Ensino médio completo", 1],
    ["2º grau completo", 1],
    ["Curso técnico em Logística", 2],
    ["Técnico em Segurança do Trabalho - Escola Superior Exemplo", 2],
    ["Bacharelado em Administração", 3],
    ["Superior completo em Letras", 3],
    ["Tecnólogo em Redes", 3],
    ["Engenharia Civil - Universidade Exemplo", 3],
    ["Pós-graduação em Gestão de Pessoas", 4],
    ["MBA em Finanças", 4],
    ["Mestrado em Educação", 4],
    ["Doutorado em Física", 5],
  ])("%s", (text, rank) => {
    expect(classifyPortugueseEducation(text)?.rank).toBe(rank);
    expect(education(text).highestEducation?.levelRank).toBe(rank);
  });

  it.each([
    ["Superior incompleto em Direito", 1],
    ["Bacharelado em Direito (cursando)", 1],
    ["Administração - Ensino superior - 5º semestre", 1],
    ["Bacharelado em Direito - 2024 a atual", 1],
    ["MBA em Finanças - em andamento", 3],
    ["Técnico em Logística (trancado)", 0],
    ["Ensino médio incompleto", 0],
    ["Ensino fundamental completo", 0],
  ])("does not credit an unfinished or lower level: %s", (text, rank) => {
    expect(education(text).highestEducation?.levelRank).toBe(rank);
  });

  it("names the course, not the dates before it", () => {
    expect(education("2018-2022 - Bacharelado em Enfermagem - Faculdade Modelo").highestEducation).toMatchObject({
      degreeName: "Bacharelado em Enfermagem",
      institution: "Faculdade Modelo",
    });
  });

  it("applies a status written on the next line", () => {
    expect(education("Bacharelado em Direito - Faculdade Exemplo\nStatus: em andamento").highestEducation?.levelRank).toBe(1);
  });

  it("does not take Bahia or Maranhão for a degree", () => {
    expect(education("Colégio Exemplo - Salvador/BA").highestEducation?.levelRank).toBe(0);
    expect(education("Escola Exemplo, São Luís - MA").highestEducation?.levelRank).toBe(0);
  });

  it.each([
    ["Ensino médio completo", 1],
    ["Superior completo em Administração, Economia ou áreas afins", 3],
    ["Técnico ou superior", 2],
    ["Superior completo ou cursando", 1],
    ["Ensino médio completo; desejável superior", 1],
    ["Pós-graduação", 4],
    ["Não exigida", null],
  ])("reads what the job asks for: %s", (text, rank) => {
    expect(portugueseEducationRequirement(text)).toBe(rank);
  });
});

describe("negation and ambiguous words", () => {
  const terms = createTermReader(PORTUGUESE);

  it("reads 'no' as 'in the' in a Portuguese resume and as a negation elsewhere", () => {
    expect(terms.negates("Atuei no Excel e no SAP", "Excel")).toBe(false);
    expect(createTermReader("Worked with the team").negates("No Excel experience", "Excel")).toBe(true);
  });

  it.each(["Não tenho experiência com Excel", "Nunca usei Excel", "Sem conhecimento em Excel", "Trabalho sem Excel"])(
    "negates: %s",
    (text) => {
      expect(terms.negates(text, "Excel")).toBe(true);
    },
  );

  it.each(["Não só Excel, mas todo o Office", "Trabalho sem erros no Excel", "Não fumante. Excel avançado"])(
    "does not negate: %s",
    (text) => {
      expect(terms.negates(text, "Excel")).toBe(false);
    },
  );

  it("ignores accents in both directions", () => {
    expect(terms.mentions("Gestao de estoque e logistica", "Logística")).toBe(true);
    expect(terms.mentions("Logística reversa", "logistica")).toBe(true);
  });

  it("does not take the word 'sem', the state GO or 'R$' for a skill", () => {
    expect(terms.mentions("Operação sem perdas", "SEM")).toBe(false);
    expect(terms.mentions("EXPERIÊNCIA SEM REGISTRO", "SEM")).toBe(false);
    expect(terms.mentions("Campanhas de SEO e SEM", "SEM")).toBe(true);
    expect(terms.mentions("Filial de Goiânia - GO", "Go")).toBe(false);
    expect(terms.mentions("Serviços em Go", "Go")).toBe(true);
    expect(terms.mentions("Vendas de R$ 50 mil", "R")).toBe(false);
    expect(matchSkillConceptsInText("Atendimento sem erros").map((item) => item.conceptId)).not.toContain("skill:sem");
    expect(matchSkillConceptsInText("Google Ads, SEO, SEM").map((item) => item.conceptId)).toContain("skill:sem");
  });

  it("finds Portuguese names of known skills", () => {
    const found = (text: string) => matchSkillConceptsInText(text).map((item) => item.conceptId);
    expect(found("Squads com metodologias ágeis")).toContain("skill:agile");
    expect(found("Gestão de tráfego pago")).toContain("skill:paid-acquisition");
    expect(found("Infraestrutura como código na nuvem")).toContain("skill:terraform");
  });
});

describe("job requirements in Portuguese", () => {
  function criteria(job: Partial<Parameters<typeof evaluateCandidateWithRules>[0]["job"]>) {
    return evaluateCandidateWithRules({
      job: { title: "", description: "", requirements: null, experienceLevel: null, education: null, keywords: [], ...job },
      candidate: { resumeText: "", answers: [] },
      referenceDate: REF,
    }).rubric.criteria;
  }

  it.each([
    ["Mínimo de 3 anos de experiência em vendas", 36],
    ["Experiência mínima de 6 meses na função", 6],
    ["Experiência de 2 anos como vendedor", 24],
    ["Maior de 18 anos", null],
    ["Empresa com 57 anos de mercado", null],
    ["Contrato de experiência de 3 meses", null],
    ["Experiência em vendas, idade mínima de 18 anos", null],
  ])("%s", (text, months) => {
    expect(portugueseTenureMonths(text)).toBe(months);
  });

  it("keeps a minimum in months when the rubric is evaluated again", () => {
    const [experience] = criteria({ requirements: "Experiência mínima de 6 meses." });
    expect(experience).toMatchObject({ label: "Experience", minimumMonths: 6 });
  });

  it.each([
    ["Sênior", 5],
    ["Pleno", 2],
    ["Especialista", 5],
  ])("reads the level %s", (level, years) => {
    expect(criteria({ experienceLevel: level })[0]).toMatchObject({ label: "Experience", minimumValue: years });
  });

  it("separates what is required from what is desirable", () => {
    const found = criteria({
      requirements: "Requisitos obrigatórios: Excel avançado e SAP. Desejável: Power BI. Inglês (diferencial).",
      keywords: ["Excel", "SAP", "Power BI", "Inglês"],
    });
    expect(found.map((item) => [item.label, item.importance])).toEqual([
      ["Excel", "required"],
      ["SAP", "required"],
      ["Power BI", "preferred"],
      ["Inglês", "preferred"],
    ]);
  });

  it.each([
    ["Excel avançado\nDesejável: Power BI", ["Excel", "Power BI"], ["preferred", "preferred"]],
    ["Requisitos: Excel, Power BI (desejável)", ["Excel", "Power BI"], ["required", "preferred"]],
    ["Desejável: Power BI. Excel é obrigatório", ["Excel", "Power BI"], ["required", "preferred"]],
  ])("reads %j", (requirements, keywords, importance) => {
    expect(criteria({ requirements, keywords }).map((item) => item.importance)).toEqual(importance);
  });

  it("reads years asked for one skill", () => {
    const [skill] = criteria({ requirements: "3 anos de experiência com Python.", keywords: ["Python"] });
    expect(skill).toMatchObject({ label: "Python", minimumValue: 3 });
  });
});

describe("job titles", () => {
  it.each([
    ["Vendedora", "occ:retail-sales"],
    ["Vendedor(a)", "occ:retail-sales"],
    ["Desenvolvedora Back-end Sênior", "occ:backend-engineer"],
    ["Analista de Dados Pleno", "occ:data-analyst"],
    ["Técnica em Segurança do Trabalho", "occ:workplace-safety"],
    ["Engenheiro de Segurança do Trabalho", "occ:workplace-safety"],
    ["Auxiliar Administrativo", "occ:administrative-assistant"],
  ])("%s", (title, id) => {
    expect(normalizeJobTitle(title).occupationId).toBe(id);
  });

  it.each(["Analista de Sistemas", "Auxiliar de Produção", "Analista de Qualidade"])("does not guess: %s", (title) => {
    expect(normalizeJobTitle(title).occupationId).toBeUndefined();
  });

  it("reads seniority with accents", () => {
    expect(extractSeniority("Analista Sênior")).toBe("senior");
    expect(extractSeniority("Analista Júnior")).toBe("junior");
    expect(extractSeniority("Coordenadora de Vendas")).toBe("manager");
    expect(extractSeniority("Estagiária de RH")).toBe("intern");
  });
});

describe("quantified evidence", () => {
  const provenance = { sourceType: "resume", rawText: "" } as const;

  it.each([
    ["Aumentei as vendas em 12,5%", "percentage", 12.5, "increase"],
    ["Reduzi perdas em 30 %", "percentage", 30, "decrease"],
    ["Gerenciei orçamento de R$ 1.200.000", "currency", 1_200_000, "neutral"],
    ["Carteira de R$ 2 milhões", "currency", 2_000_000, "neutral"],
    ["Atendi 1.500 clientes", "count", 1500, "neutral"],
  ])("%s", (text, type, numericValue, direction) => {
    expect(extractImpactMetrics(text, provenance)[0]).toMatchObject({ type, numericValue, direction });
  });

  it("reads rates per period", () => {
    expect(extractImpactMetrics("Média de 120 atendimentos por dia", provenance)[0]).toMatchObject({
      type: "volume",
      numericValue: 120,
      unit: "/dia",
    });
  });
});
