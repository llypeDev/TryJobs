import type { StageKind } from "@tryjobs/db/stage-kind";

import { SAMPLE_EMAIL_DOMAIN, SAMPLE_JOB_TITLE, SAMPLE_SOURCE } from "./constants";

/**
 * The synthetic records a sample batch writes, as plain data, in Portuguese (the
 * product's default language). Persistence lives in service.ts; keeping the
 * shape here makes the dataset testable without a database. Names are invented,
 * emails are non-deliverable, and days are relative to the moment the batch is
 * loaded.
 */

export type SampleJobPlan = {
  title: string;
  department: string;
  location: string;
  employmentType: "full_time";
  workplaceType: "remote";
  description: string;
};

export type SampleCandidatePlan = {
  key: string;
  firstName: string;
  lastName: string;
  email: string;
  headline: string;
  summary: string;
  skills: string[];
  /** Pipeline stage by kind, so the target stage never depends on its name. */
  stage: StageKind;
  appliedDaysAgo: number;
  source: string;
};

export type SampleNotePlan = {
  candidateKey: string;
  body: string;
};

export type SampleInterviewPlan = {
  candidateKey: string;
  title: string;
  type: "technical";
  mode: "video";
  /** Whole days from the batch load date, at 10:00 UTC. */
  daysFromNow: number;
};

export type SampleDataset = {
  job: SampleJobPlan;
  candidates: SampleCandidatePlan[];
  notes: SampleNotePlan[];
  interviews: SampleInterviewPlan[];
};

export const SAMPLE_CANDIDATE_TOTAL = 8;
export const SAMPLE_LOCATION = "Remoto, Brasil";

/** Rich-text (HTML) description, the same format the job editor stores. */
const SAMPLE_JOB_DESCRIPTION = [
  "<p>Nosso time de engenharia de produto cria ferramentas acessíveis e confiáveis que times de recrutamento usam todos os dias. Nesta posição, você vai atuar em todo o produto ao lado de design e produto, levar funcionalidades da ideia à produção e ajudar a definir a direção técnica.</p>",
  "<h3>O que você vai fazer</h3>",
  "<ul><li>Conduzir a entrega de funcionalidades de ponta a ponta, da descoberta ao lançamento e à evolução</li><li>Criar interfaces acessíveis em React e TypeScript, apoiadas por APIs bem testadas</li><li>Revisar código e design e orientar pessoas do time</li><li>Melhorar a confiabilidade e o desempenho com boa observabilidade e testes</li></ul>",
  "<h3>O que buscamos</h3>",
  "<ul><li>6 anos ou mais de experiência profissional com desenvolvimento de software</li><li>Domínio de TypeScript no frontend e no backend</li><li>Experiência com bancos de dados relacionais, como PostgreSQL</li><li>Comunicação escrita clara com produto e design</li></ul>",
  "<h3>Diferenciais</h3>",
  "<ul><li>Conhecimento de acessibilidade (WCAG 2.2)</li><li>Experiência com arquitetura de produtos usados por várias empresas</li></ul>",
  "<h3>O que oferecemos</h3>",
  "<ul><li>Salário competitivo e participação nos resultados</li><li>Plano de saúde e odontológico</li><li>Verba anual para estudos e auxílio home office</li></ul>",
  "<h3>Local e modelo de trabalho</h3>",
  "<p>Trabalho remoto em todo o Brasil, com dois encontros presenciais do time por ano.</p>",
  "<h3>Nosso processo seletivo</h3>",
  "<ol><li>Conversa com o recrutamento (30 minutos)</li><li>Conversa com a liderança da área (45 minutos)</li><li>Entrevista técnica em dupla, sem teste para fazer em casa (90 minutos)</li><li>Conversa sobre arquitetura e com o time (60 minutos)</li><li>Referências e proposta</li></ol>",
].join("");

export function buildSampleDataset(): SampleDataset {
  const candidates: SampleCandidatePlan[] = [
    candidate("amara-okafor", "Amara", "Okafor", "Líder de frontend, 7 anos", ["React", "TypeScript", "Design systems"], "applied", 2),
    candidate("liam-chen", "Liam", "Chen", "Desenvolvimento full-stack, 5 anos", ["Node.js", "PostgreSQL", "React"], "applied", 5),
    candidate("priya-raman", "Priya", "Raman", "Engenharia de produto, 6 anos", ["TypeScript", "Análise de dados", "Testes"], "screening", 9),
    candidate("mateo-rossi", "Mateo", "Rossi", "Desenvolvimento backend, 8 anos", ["Go", "Kubernetes", "Observabilidade"], "screening", 12),
    candidate("hannah-muller", "Hannah", "Muller", "Engenharia de software sênior, 9 anos", ["React", "Desempenho", "Acessibilidade"], "interview", 16),
    candidate("kofi-mensah", "Kofi", "Mensah", "Engenharia de plataforma, 6 anos", ["Rust", "Sistemas distribuídos", "SQL"], "interview", 20),
    candidate("sofia-lindqvist", "Sofia", "Lindqvist", "Especialista em engenharia de software, 11 anos", ["Arquitetura", "TypeScript", "Mentoria"], "offer", 24),
    candidate("jun-park", "Jun", "Park", "Desenvolvimento júnior, 2 anos", ["JavaScript", "CSS"], "rejected", 30),
  ];

  return {
    job: {
      title: SAMPLE_JOB_TITLE,
      department: "Engenharia",
      location: SAMPLE_LOCATION,
      employmentType: "full_time",
      workplaceType: "remote",
      description: SAMPLE_JOB_DESCRIPTION,
    },
    candidates,
    notes: [
      {
        candidateKey: "priya-raman",
        body: "Conduziu bem uma migração de dados analíticos. Perguntar sobre a rotina de plantão.",
      },
      {
        candidateKey: "hannah-muller",
        body: "Pediu uma conversa sobre arquitetura. Agendar com o time técnico.",
      },
      {
        candidateKey: "sofia-lindqvist",
        body: "Faixa da proposta combinada com a liderança. Aguardando as referências.",
      },
    ],
    interviews: [
      {
        candidateKey: "hannah-muller",
        title: "Entrevista técnica",
        type: "technical",
        mode: "video",
        daysFromNow: 2,
      },
    ],
  };
}

/** What an evaluation of this candidate would still want to confirm. */
export function sampleEvaluationGap(plan: SampleCandidatePlan): string {
  if (plan.stage === "rejected") {
    return "Dois anos de experiência; a posição exige experiência sênior em arquitetura e mentoria.";
  }
  if (plan.stage === "offer") return "Concluir as referências pendentes antes de fechar a proposta.";
  return plan.key === "mateo-rossi" || plan.key === "kofi-mensah"
    ? "Confirmar a experiência prática com frontend para esta posição de produto."
    : "Confirmar na entrevista a experiência com arquitetura.";
}

/** A one-page resume made only of what the profile says. */
export function sampleResume(plan: SampleCandidatePlan, phone: string) {
  return {
    fileName: `${plan.firstName}-${plan.lastName}-CV.pdf`,
    lines: [
      { text: `${plan.firstName} ${plan.lastName}`, bold: true },
      { text: plan.headline },
      { text: `${plan.email}  |  ${phone}  |  ${SAMPLE_LOCATION}` },
      { text: "", gap: 8 },
      { text: "RESUMO", bold: true },
      { text: plan.summary },
      { text: "", gap: 8 },
      { text: "COMPETÊNCIAS", bold: true },
      ...plan.skills.map((skill) => ({ text: `  •  ${skill}` })),
    ],
  };
}

function candidate(
  key: string,
  firstName: string,
  lastName: string,
  headline: string,
  skills: string[],
  stage: StageKind,
  appliedDaysAgo: number,
): SampleCandidatePlan {
  const summaries: Record<string, string> = {
    "amara-okafor": "Líder de frontend com sete anos criando produtos em React e TypeScript. Conduziu uma biblioteca de componentes usada por três times, documentou padrões de interação acessíveis e orientou pessoas de frontend. Busca uma posição que una entrega e liderança técnica.",
    "liam-chen": "Cinco anos entregando produtos por assinatura. Criou APIs em Node.js com PostgreSQL e fluxos de gestão de conta em React. Cuida das funcionalidades desde o modelo de dados até os testes, a publicação e o suporte em produção.",
    "priya-raman": "Seis anos transformando perguntas de produto em funcionalidades confiáveis. Conduziu uma migração de dados analíticos com contratos de eventos em TypeScript e testes automáticos, sem perder o histórico dos relatórios. Tem interesse em cuidar do trabalho de ponta a ponta e em um plantão sustentável.",
    "mateo-rossi": "Oito anos criando serviços em Go. Operou cargas em Kubernetes, implantou painéis de nível de serviço e rastreamento e melhorou a passagem de incidentes. Forte em confiabilidade de backend; precisaria aprofundar a experiência em frontend para uma posição de produto.",
    "hannah-muller": "Nove anos aprimorando aplicações React. Reduziu a lentidão das telas com medição e renderização incremental e resolveu, com o time de design, problemas de navegação por teclado e leitor de tela. Quer uma conversa sobre arquitetura junto com a entrevista técnica.",
    "kofi-mensah": "Seis anos criando serviços distribuídos em Rust e SQL. Entregou rotinas de processamento de dados com nova tentativa e recuperação e documentou os procedimentos de operação para o time de suporte. Quer aplicar essa experiência mais perto do produto e do cliente.",
    "sofia-lindqvist": "Onze anos entregando plataformas de produto. Conduziu revisões de arquitetura de serviços em TypeScript, ajudou times a planejar migrações graduais e preparou pessoas para a liderança técnica. A faixa da proposta está alinhada com a liderança; faltam as referências.",
    "jun-park": "Dois anos criando interfaces responsivas em JavaScript e componentes em CSS. Entregou funcionalidades pequenas com revisão de código e cuidou da compatibilidade entre navegadores. Perfil promissor em início de carreira, mas ainda não atende aos requisitos de arquitetura e mentoria desta posição.",
  };
  const local = `${firstName}.${lastName}`.toLowerCase();
  return {
    key,
    firstName,
    lastName,
    email: `${local}@${SAMPLE_EMAIL_DOMAIN}`,
    headline,
    summary: summaries[key],
    skills,
    stage,
    appliedDaysAgo,
    source: SAMPLE_SOURCE,
  };
}
