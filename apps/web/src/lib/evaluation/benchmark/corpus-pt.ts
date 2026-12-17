/**
 * Gold fixtures for Brazilian Portuguese resumes (synthetic people and
 * employers). Each one covers a way Brazilian resumes are really laid out.
 */

import type { BenchmarkFixture } from "./types";

const retailLabelledFields: BenchmarkFixture = {
  id: "pt-retail-labelled-fields",
  tags: ["role:retail", "seniority:junior", "lang:pt", "layout:labelled-fields"],
  description: "Store resume with labelled fields (Empresa/Cargo/Período), full dates and a state code that looks like a degree.",
  resumeText: `CURRÍCULO
Nome: Joana Exemplo da Silva
Brasileira, solteira, 32 anos
Endereço: Rua das Flores, 100 - Salvador/BA
E-mail: joana@example.com

OBJETIVO
Atuar na área de vendas.

ESCOLARIDADE
Ensino médio completo - Colégio Estadual Exemplo, Salvador/BA (2010)

EXPERIÊNCIA PROFISSIONAL
Empresa: Lojas Exemplo S.A.
Cargo: Vendedora
Período: 01/03/2018 a 15/05/2021
Atividades: atendimento ao cliente e vendas no crediário, com metas no CRM

Empresa: Supermercado Modelo
Função: Operadora de caixa
Período: jan/2016 a fev/2018
Principais atividades: fechamento de caixa sem divergências

CURSOS COMPLEMENTARES
Excel básico
`,
  job: {
    title: "Vendedor(a)",
    description: "Atendimento e vendas na loja.",
    requirements: "Ensino médio completo. Experiência mínima de 6 meses com vendas. Maior de 18 anos.",
    experienceLevel: null,
    education: "Ensino médio completo",
    keywords: ["Vendas", "CRM"],
  },
  gold: {
    positions: [
      { title: "Vendedora", company: "Lojas Exemplo S.A.", startYear: 2018, endYear: 2021, isCurrent: false },
      { title: "Operadora de caixa", company: "Supermercado Modelo", startYear: 2016, endYear: 2018, isCurrent: false },
    ],
    education: [{ degreeName: "Ensino médio completo", levelRank: 1 }],
    skills: [{ conceptId: "skill:crm", evidenceKinds: ["demonstrated_role"] }],
    timelineMonths: 63, // 38 + 25
    criterionExpectations: [
      { label: "Vendas", type: "skill", expectedStatus: "met" },
      { label: "CRM", type: "skill", expectedStatus: "met" },
      { label: "Experience", type: "experience_duration", expectedStatus: "met" },
      { label: "Education", type: "education", expectedStatus: "met" },
      { label: "Vendedor(a)", type: "domain_title", expectedStatus: "met" },
    ],
  },
};

const stockUnfinishedDegree: BenchmarkFixture = {
  id: "pt-stock-unfinished-degree",
  tags: ["role:operations", "seniority:junior", "lang:pt", "timeline:current_role", "adversarial:unfinished_degree"],
  description: "Employer, title and dates on separate lines. An unfinished degree must not count as a degree.",
  resumeText: `Carlos Exemplo
Estoquista

Experiência
Comercial Quero-Teste (2019 - atual)
Estoquista
• Controle de estoque no SAP e no Excel
• Redução de 30% nas perdas

Mercado Central
Repositor
março de 2015 a dezembro de 2018
- Reposição de mercadorias sem erros

Formação
Superior incompleto em Administração - Faculdade Exemplo
Técnico em Logística - Escola Técnica Exemplo (2014)

Habilidades
Pacote Office, SAP, trabalho em equipe
`,
  job: {
    title: "Estoquista",
    description: "Controle do estoque da loja.",
    requirements: "Excel obrigatório.",
    experienceLevel: "Pleno",
    education: "Ensino superior completo",
    keywords: ["Excel", "SAP"],
  },
  gold: {
    positions: [
      { title: "Estoquista", company: "Comercial Quero-Teste", startYear: 2019, isCurrent: true },
      { title: "Repositor", company: "Mercado Central", startYear: 2015, endYear: 2018, isCurrent: false },
    ],
    education: [{ degreeName: "Técnico em Logística", levelRank: 2 }],
    skills: [],
    timelineMonths: 129, // 84 + 45
    criterionExpectations: [
      // "no Excel" means "in Excel" here.
      { label: "Excel", type: "skill", expectedStatus: "met" },
      { label: "SAP", type: "skill", expectedStatus: "met" },
      { label: "Experience", type: "experience_duration", expectedStatus: "met" },
      { label: "Education", type: "education", expectedStatus: "not_met" },
      { label: "Estoquista", type: "domain_title", expectedStatus: "met" },
    ],
  },
};

const fullStackNegation: BenchmarkFixture = {
  id: "pt-fullstack-negation",
  tags: ["role:fullstack", "seniority:senior", "lang:pt", "adversarial:negation", "timeline:short_years"],
  description: "Two-digit years, hyphenated titles and a skill the candidate says they do not have.",
  resumeText: `Pedro Exemplo
Desenvolvedor Full-Stack

RESUMO PROFISSIONAL
Desenvolvedor com vivência em produtos digitais.

EXPERIÊNCIA PROFISSIONAL
Desenvolvedor Full-Stack | Acme Tecnologia | 03/18 a 05/21
Desenvolvimento de APIs em Node.js e telas em React, com testes automatizados.
Atuei no Docker e no PostgreSQL.

Desenvolvedor Back-end na Beta Sistemas (06/2021 - até o momento)
Não tenho experiência com Java, usada por outra equipe
Serviços em Python

FORMAÇÃO ACADÊMICA
Tecnólogo em Análise e Desenvolvimento de Sistemas – Faculdade Exemplo – 2017
Pós-graduação em Engenharia de Software - Universidade Exemplo (2019)

CONHECIMENTOS TÉCNICOS
React, Node.js, TypeScript
`,
  job: {
    title: "Desenvolvedor Full Stack",
    description: "Evolução da plataforma.",
    requirements: "Requisitos: React. Desejável: Java.",
    experienceLevel: "Sênior",
    education: "Graduação completa",
    keywords: ["React", "Docker", "Java"],
  },
  gold: {
    positions: [
      { title: "Desenvolvedor Full-Stack", company: "Acme Tecnologia", startYear: 2018, endYear: 2021, isCurrent: false },
      { title: "Desenvolvedor Back-end", company: "Beta Sistemas", startYear: 2021, isCurrent: true },
    ],
    education: [{ degreeName: "Pós-graduação em Engenharia de Software", levelRank: 4 }],
    skills: [
      { conceptId: "skill:react", evidenceKinds: ["demonstrated_role", "declared"] },
      { conceptId: "skill:nodejs", evidenceKinds: ["demonstrated_role", "declared"] },
      { conceptId: "skill:docker", evidenceKinds: ["demonstrated_role"] },
      { conceptId: "skill:postgresql", evidenceKinds: ["demonstrated_role"] },
      { conceptId: "skill:python", evidenceKinds: ["demonstrated_role"] },
      { conceptId: "skill:typescript", evidenceKinds: ["declared"] },
    ],
    timelineMonths: 101, // 38 + 63
    criterionExpectations: [
      { label: "React", type: "skill", expectedStatus: "met" },
      { label: "Docker", type: "skill", expectedStatus: "met" },
      { label: "Java", type: "skill", expectedStatus: "not_demonstrated" },
      { label: "Experience", type: "experience_duration", expectedStatus: "met" },
      { label: "Education", type: "education", expectedStatus: "met" },
      { label: "Desenvolvedor Full Stack", type: "domain_title", expectedStatus: "met" },
    ],
  },
};

const productExportedProfile: BenchmarkFixture = {
  id: "pt-product-exported-profile",
  tags: ["role:product", "seniority:senior", "lang:pt", "layout:exported-profile"],
  description: "Profile exported from a professional network: employer, title, dates and place, one per line.",
  resumeText: `Contato
ana@example.com
Principais competências
Gestão de Produto
Metodologias Ágeis
Resumo
Profissional de tecnologia.
Experiência
Banco Exemplo
Gerente de Produto
janeiro de 2020 - o momento (6 anos 8 meses)
São Paulo, SP
Responsável pela estratégia do aplicativo com metodologias ágeis.
Fintech Modelo
Analista de Negócios
março de 2016 - dezembro de 2019 (3 anos 10 meses)
Curitiba, Paraná, Brasil
Levantamento de requisitos, testes e documentação
Formação acadêmica
Universidade Exemplo do Paraná
Bacharelado em Ciência da Computação · (2011 - 2015)
MBA em Gestão de Projetos (cursando)
`,
  job: {
    title: "Gerente de Produto",
    description: "Dono da estratégia do produto.",
    requirements: "5 anos de experiência.",
    experienceLevel: null,
    education: "Ensino superior completo",
    keywords: ["Agile", "Gestão de Produto"],
  },
  gold: {
    positions: [
      { title: "Gerente de Produto", company: "Banco Exemplo", startYear: 2020, isCurrent: true },
      { title: "Analista de Negócios", company: "Fintech Modelo", startYear: 2016, endYear: 2019, isCurrent: false },
    ],
    education: [{ degreeName: "Bacharelado em Ciência da Computação", levelRank: 3 }],
    skills: [
      { conceptId: "skill:product-management", evidenceKinds: ["declared"] },
      { conceptId: "skill:agile", evidenceKinds: ["demonstrated_role", "declared"] },
    ],
    timelineMonths: 125, // 80 + 45
    criterionExpectations: [
      { label: "Agile", type: "skill", expectedStatus: "met" },
      { label: "Gestão de Produto", type: "skill", expectedStatus: "met" },
      { label: "Experience", type: "experience_duration", expectedStatus: "met" },
      { label: "Education", type: "education", expectedStatus: "met" },
      { label: "Gerente de Produto", type: "domain_title", expectedStatus: "met" },
    ],
  },
};

const driverAdmissionDates: BenchmarkFixture = {
  id: "pt-driver-admission-dates",
  tags: ["role:transport", "seniority:mid", "lang:pt", "layout:inline-headings"],
  description: "Headings and content on one line, and separate admission and leaving dates.",
  resumeText: `Marcos Exemplo
Escolaridade: Ensino fundamental completo
Experiência:
Construtora Exemplo
Cargo: Motorista
Admissão: 02/2012
Saída: 10/2015
Transporte de materiais e entregas em obras

Transportes Modelo Ltda
Cargo: Motorista de caminhão
Admissão: 11/2015
Entregas para lojas do Rio Grande do Sul
Habilidades: CNH categoria D, direção defensiva
`,
  job: {
    title: "Motorista",
    description: "Entregas na região.",
    requirements: "CNH categoria D obrigatória. 2 anos de experiência.",
    experienceLevel: null,
    education: "Ensino médio completo",
    keywords: ["CNH categoria D"],
  },
  gold: {
    positions: [
      { title: "Motorista", company: "Construtora Exemplo", startYear: 2012, endYear: 2015, isCurrent: false },
      { title: "Motorista de caminhão", company: "Transportes Modelo Ltda", startYear: 2015, isCurrent: true },
    ],
    education: [],
    skills: [],
    timelineMonths: 174, // 44 + 130
    criterionExpectations: [
      { label: "CNH categoria D", type: "skill", expectedStatus: "met" },
      { label: "Experience", type: "experience_duration", expectedStatus: "met" },
      // Primary school has no rank on the scale: a person decides, the engine does not reject.
      { label: "Education", type: "education", expectedStatus: "unknown" },
      { label: "Motorista", type: "domain_title", expectedStatus: "met" },
    ],
  },
};

export const portugueseFixtures: BenchmarkFixture[] = [
  retailLabelledFields,
  stockUnfinishedDegree,
  fullStackNegation,
  productExportedProfile,
  driverAdmissionDates,
];
