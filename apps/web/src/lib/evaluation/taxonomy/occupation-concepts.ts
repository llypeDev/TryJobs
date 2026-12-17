/**
 * Occupation / Title Normalization — Phase 3 (Audit doc §24 Phase 3, §8 analog).
 *
 * Normalizes raw job titles to canonical occupation concepts with:
 * - stable TryJobs IDs (optional external O*NET-SOC / ESCO mapping hooks)
 * - seniority extraction (intern → principal) kept SEPARATE from the role family
 * - related-but-not-equivalent separation (e.g. "Product Manager" ≠ "Project Manager")
 *
 * Hard rules:
 * - Ambiguous titles stay unresolved/low-confidence — never guessed (exit gate).
 * - NO career-velocity bonus anywhere (exit gate / §16.4). Seniority is a
 *   neutral fact, never a quality signal.
 */

export type SeniorityLevel =
  | "intern"
  | "junior"
  | "mid"
  | "senior"
  | "lead"
  | "principal"
  | "manager"
  | "director"
  | "executive"
  | "unknown";

export interface OccupationConcept {
  id: string; // stable TryJobs ID, e.g. "occ:software-engineer"
  canonicalName: string;
  aliases: string[];
  /** Broader occupation family for relevance grouping (never equivalence). */
  family: string;
  /** Related occupations that must NOT be treated as the same role. */
  relatedOccupations?: string[];
  externalIds?: { onetSoc?: string; escoUri?: string };
}

export interface TitleNormalizationResult {
  rawTitle: string;
  occupationId?: string;
  canonicalName?: string;
  seniority: SeniorityLevel;
  method: "exact" | "alias" | "family" | "unresolved";
  confidence: number; // 0-1
}

const SENIORITY_PATTERNS: Array<{ level: SeniorityLevel; pattern: RegExp }> = [
  { level: "executive", pattern: /\b(cto|ceo|cfo|coo|vp|vice[-\s]+president[e]?|head\s+of|chief)\b/i },
  { level: "director", pattern: /\b(director|director[a]?|diretor[a]?)\b/i },
  { level: "manager", pattern: /\b(manager|gerente|supervisor[a]?|team\s+lead|coordinador[a]?|coordenador[a]?|encarregad[oa])\b/i },
  { level: "principal", pattern: /\b(principal|distinguished|fellow)\b/i },
  { level: "lead", pattern: /\b(lead|staff|l[ií]der|lider)\b/i },
  { level: "senior", pattern: /\b(senior|sr\.?|sr\b|s[eé]nior)\b/i },
  { level: "mid", pattern: /\b(mid|intermediate|semi[-\s]?senior|pleno)\b/i },
  { level: "junior", pattern: /\b(junior|jr\.?|jr\b|entry[-\s]?level|associate)\b/i },
  { level: "intern", pattern: /\b(intern|trainee|pasante|becario|practicante|estagi[aá]ri[oa]|aprendiz)\b/i },
];

/** Extract seniority signal from a raw title. Neutral fact, never a score. */
export function extractSeniority(rawTitle: string): SeniorityLevel {
  // Without accents, "Sênior" and "Júnior" read like the other languages' forms.
  const title = rawTitle.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  for (const { level, pattern } of SENIORITY_PATTERNS) {
    if (pattern.test(title)) return level;
  }
  return "unknown";
}

/**
 * Built-in occupation taxonomy (seed). Kept intentionally small and governed;
 * designed to be extended by versioned O*NET/ESCO imports, never a giant
 * hand-maintained synonym pile (§23.4).
 */
export const BUILT_IN_OCCUPATIONS: OccupationConcept[] = [
  // Engineering family
  { id: "occ:backend-engineer", canonicalName: "Backend Engineer", family: "software-engineering", aliases: ["Backend Developer", "Backend Software Engineer", "Server-Side Engineer", "Desarrollador Backend", "Backend Dev", "Desenvolvedor Backend", "Desenvolvedor Back End", "Engenheiro de Software Backend"], relatedOccupations: ["occ:fullstack-engineer", "occ:devops-engineer"], externalIds: { onetSoc: "15-1252.00" } },
  { id: "occ:frontend-engineer", canonicalName: "Frontend Engineer", family: "software-engineering", aliases: ["Frontend Developer", "Front-End Engineer", "Front End Developer", "Desarrollador Frontend", "UI Engineer", "Web Developer", "Desenvolvedor Frontend", "Desenvolvedor Front End", "Desenvolvedor Web"], relatedOccupations: ["occ:fullstack-engineer"], externalIds: { onetSoc: "15-1252.00" } },
  { id: "occ:fullstack-engineer", canonicalName: "Full Stack Engineer", family: "software-engineering", aliases: ["Fullstack Developer", "Full-Stack Developer", "Full Stack Developer", "Desarrollador Full Stack", "Desenvolvedor Full Stack", "Desenvolvedor Fullstack"], relatedOccupations: ["occ:backend-engineer", "occ:frontend-engineer"] },
  { id: "occ:mobile-engineer", canonicalName: "Mobile Engineer", family: "software-engineering", aliases: ["Mobile Developer", "iOS Engineer", "Android Engineer", "iOS Developer", "Android Developer", "Desarrollador Móvil", "Desenvolvedor Mobile", "Desenvolvedor Android", "Desenvolvedor iOS"] },
  { id: "occ:devops-engineer", canonicalName: "DevOps Engineer", family: "platform", aliases: ["Site Reliability Engineer", "SRE", "Platform Engineer", "Infrastructure Engineer", "Cloud Engineer", "Ingeniero DevOps", "Engenheiro DevOps", "Analista DevOps", "Engenheiro de Infraestrutura"], relatedOccupations: ["occ:backend-engineer"] },
  { id: "occ:data-engineer", canonicalName: "Data Engineer", family: "data", aliases: ["Data Platform Engineer", "ETL Engineer", "Ingeniero de Datos", "Engenheiro de Dados"], relatedOccupations: ["occ:data-scientist", "occ:data-analyst"] },
  { id: "occ:data-scientist", canonicalName: "Data Scientist", family: "data", aliases: ["ML Engineer", "Machine Learning Engineer", "Científico de Datos", "AI Engineer", "Cientista de Dados", "Engenheiro de Machine Learning"], relatedOccupations: ["occ:data-engineer", "occ:data-analyst"] },
  { id: "occ:data-analyst", canonicalName: "Data Analyst", family: "data", aliases: ["Business Analyst", "BI Analyst", "Analista de Datos", "Analista de Dados", "Analista de BI", "Analista de Business Intelligence", "Analista de Negócios"], relatedOccupations: ["occ:data-scientist"] },
  { id: "occ:qa-engineer", canonicalName: "QA Engineer", family: "software-engineering", aliases: ["Quality Assurance Engineer", "QA Analyst", "Test Engineer", "SDET", "Analista QA", "Analista de Testes", "Testador de Software"], relatedOccupations: [] },
  { id: "occ:security-engineer", canonicalName: "Security Engineer", family: "platform", aliases: ["Security Analyst", "AppSec Engineer", "Cybersecurity Engineer", "Ingeniero de Seguridad", "Analista de Segurança da Informação", "Engenheiro de Segurança da Informação", "Analista de Cibersegurança"] },
  // Product / Design family
  { id: "occ:product-manager", canonicalName: "Product Manager", family: "product", aliases: ["PM", "Product Owner", "Gerente de Producto", "Gerente de Produto", "Gerente de Produtos"], relatedOccupations: ["occ:project-manager"] },
  { id: "occ:project-manager", canonicalName: "Project Manager", family: "product", aliases: ["Program Manager", "Gerente de Proyecto", "Gerente de Projeto", "Gerente de Projetos"], relatedOccupations: ["occ:product-manager"] },
  { id: "occ:designer", canonicalName: "Product Designer", family: "design", aliases: ["UX Designer", "UI Designer", "UI/UX Designer", "UX/UI Designer", "Diseñador UX", "Designer de Produto", "Designer UX", "Designer de Interface"], relatedOccupations: [] },
  // GTM family
  { id: "occ:marketing", canonicalName: "Marketing Manager", family: "marketing", aliases: ["Growth Marketing Manager", "Marketing Specialist", "Growth Marketer", "Digital Marketing Manager", "Gerente de Marketing", "Analista de Marketing", "Especialista em Marketing", "Coordenador de Marketing", "Analista de Marketing Digital"], relatedOccupations: ["occ:sales"] },
  { id: "occ:sales", canonicalName: "Account Executive", family: "sales", aliases: ["Sales Representative", "Sales Executive", "AE", "Ejecutivo de Ventas", "Executivo de Vendas", "Executivo de Contas", "Representante Comercial", "Representante de Vendas", "Consultor de Vendas", "Consultor Comercial", "Vendedor Externo"], relatedOccupations: ["occ:marketing"] },
  { id: "occ:customer-support", canonicalName: "Customer Support", family: "support", aliases: ["Customer Success", "Support Engineer", "Customer Service Representative", "Soporte al Cliente", "Atendente", "Atendimento ao Cliente", "Operador de Telemarketing", "Atendente de Telemarketing", "Operador de Call Center", "Analista de Suporte"], relatedOccupations: [] },
  // Other
  { id: "occ:finance", canonicalName: "Accountant", family: "finance", aliases: ["Financial Analyst", "Contador", "Controller", "Analista Financeiro", "Analista Contábil", "Assistente Financeiro", "Auxiliar Financeiro"], relatedOccupations: [] },
  { id: "occ:operations", canonicalName: "Operations Manager", family: "operations", aliases: ["Operations Coordinator", "Operations Analyst", "Gerente de Operaciones", "Gerente de Operações", "Analista de Operações", "Coordenador de Operações"], relatedOccupations: [] },
  // Store, warehouse and office roles
  { id: "occ:retail-sales", canonicalName: "Retail Salesperson", family: "sales", aliases: ["Vendedor", "Vendedor Interno", "Vendedor de Loja", "Atendente de Loja", "Balconista", "Operador de Vendas"], relatedOccupations: [] },
  { id: "occ:cashier", canonicalName: "Cashier", family: "store-operations", aliases: ["Operador de Caixa", "Caixa", "Atendente de Caixa", "Fiscal de Caixa"], relatedOccupations: [] },
  { id: "occ:stock-clerk", canonicalName: "Stock Clerk", family: "logistics", aliases: ["Estoquista", "Auxiliar de Estoque", "Repositor", "Repositor de Mercadorias"], relatedOccupations: [] },
  { id: "occ:warehouse-clerk", canonicalName: "Warehouse Clerk", family: "logistics", aliases: ["Almoxarife", "Auxiliar de Almoxarifado", "Conferente", "Conferente de Mercadorias", "Auxiliar de Logística", "Auxiliar de Depósito"], relatedOccupations: [] },
  { id: "occ:store-manager", canonicalName: "Store Manager", family: "store-management", aliases: ["Gerente de Loja", "Gerente Geral de Loja", "Subgerente de Loja", "Supervisor de Loja"], relatedOccupations: [] },
  { id: "occ:administrative-assistant", canonicalName: "Administrative Assistant", family: "administration", aliases: ["Auxiliar Administrativo", "Assistente Administrativo", "Auxiliar de Escritório"], relatedOccupations: [] },
  { id: "occ:receptionist", canonicalName: "Receptionist", family: "administration", aliases: ["Recepcionista"], relatedOccupations: [] },
  { id: "occ:human-resources", canonicalName: "HR Analyst", family: "people", aliases: ["Analista de Recursos Humanos", "Analista de RH", "Assistente de RH", "Assistente de Recursos Humanos", "Auxiliar de Recursos Humanos", "Recrutador", "Analista de Recrutamento e Seleção"], relatedOccupations: [] },
  { id: "occ:driver", canonicalName: "Driver", family: "transport", aliases: ["Motorista", "Motorista Entregador", "Motorista de Caminhão"], relatedOccupations: [] },
  // Keeps workplace safety apart from information security, which shares most words in Portuguese.
  { id: "occ:workplace-safety", canonicalName: "Occupational Safety Technician", family: "workplace-safety", aliases: ["Técnico de Segurança do Trabalho", "Técnico em Segurança do Trabalho", "Engenheiro de Segurança do Trabalho"], relatedOccupations: [] },
];

/** Job posts write both genders ("Vendedor(a)"); the taxonomy lists the masculine form. */
const FEMININE_TITLES: Array<[RegExp, string]> = [
  [/\((?:a|o|as|os)\)|\/a\b/g, " "],
  [/\b(\w{2,}[dtsl]or)a\b/g, "$1"],
  [/\b(engenheir|tecnic|encarregad|executiv)a\b/g, "$1o"],
];

/** Connecting words carry no meaning: "Analista de Sistemas" is not close to "Analista de Dados". */
const CONNECTING_WORDS = new Set(["de", "do", "da", "dos", "das", "e", "em", "y", "del", "la", "el", "of", "the", "and"]);

function normalizeKey(v: string): string {
  let key = v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  for (const [pattern, replacement] of FEMININE_TITLES) key = key.replace(pattern, replacement);
  return key.replace(/[^a-z0-9]+/g, " ").trim();
}

function titleTokens(key: string): string[] {
  return key.split(" ").filter((token) => token && !CONNECTING_WORDS.has(token));
}

const CANONICAL_MAP = new Map<string, OccupationConcept>();
const ALIAS_MAP = new Map<string, OccupationConcept>();
for (const occ of BUILT_IN_OCCUPATIONS) {
  CANONICAL_MAP.set(normalizeKey(occ.canonicalName), occ);
  for (const a of occ.aliases) ALIAS_MAP.set(normalizeKey(a), occ);
}

/**
 * Normalizes a raw job title to an occupation concept + seniority.
 *
 * Precedence: exact canonical → alias → token-overlap within family (low
 * confidence) → unresolved. Ambiguous titles stay unresolved rather than
 * being guessed (Phase 3 exit gate).
 */
export function normalizeJobTitle(rawTitle: string): TitleNormalizationResult {
  const seniority = extractSeniority(rawTitle);
  const key = normalizeKey(rawTitle);

  const exact = CANONICAL_MAP.get(key);
  if (exact) {
    return { rawTitle, occupationId: exact.id, canonicalName: exact.canonicalName, seniority, method: "exact", confidence: 0.98 };
  }
  const alias = ALIAS_MAP.get(key);
  if (alias) {
    return { rawTitle, occupationId: alias.id, canonicalName: alias.canonicalName, seniority, method: "alias", confidence: 0.93 };
  }

  // Token-overlap: strip seniority words, then require ALL remaining core tokens
  // to appear in a known concept's canonical/alias. Conservative to avoid false equivalence.
  const core = titleTokens(key).filter((t) => !SENIORITY_PATTERNS.some((p) => p.pattern.test(t)));
  if (core.length > 0) {
    let best: OccupationConcept | null = null;
    let bestScore = 0;
    for (const occ of BUILT_IN_OCCUPATIONS) {
      const names = [occ.canonicalName, ...occ.aliases].map(normalizeKey);
      for (const name of names) {
        const nameTokens = titleTokens(name);
        const overlap = core.filter((t) => nameTokens.includes(t)).length;
        const score = overlap / Math.max(core.length, nameTokens.length);
        if (overlap > 0 && score > bestScore) {
          bestScore = score;
          best = occ;
        }
      }
    }
    // Require strong overlap (>=0.6) to call it a family match; else unresolved.
    if (best && bestScore >= 0.6) {
      return { rawTitle, occupationId: best.id, canonicalName: best.canonicalName, seniority, method: "family", confidence: Math.min(0.8, 0.5 + bestScore * 0.3) };
    }
  }

  return { rawTitle, seniority, method: "unresolved", confidence: 0 };
}

/**
 * True when two normalized titles are in the same occupation FAMILY but are
 * DIFFERENT concepts — relevant for a soft relevance signal, never equivalence.
 */
export function isSameOccupationFamily(a?: string, b?: string): boolean {
  if (!a || !b || a === b) return false;
  const oa = BUILT_IN_OCCUPATIONS.find((o) => o.id === a);
  const ob = BUILT_IN_OCCUPATIONS.find((o) => o.id === b);
  return Boolean(oa && ob && oa.family === ob.family);
}

/** True when `candidateOcc` is explicitly related-but-not-equivalent to `targetOcc`. */
export function isRelatedOccupationNotEquivalent(targetOccId: string, candidateOccId: string): boolean {
  const target = BUILT_IN_OCCUPATIONS.find((o) => o.id === targetOccId);
  if (!target?.relatedOccupations) return false;
  return target.relatedOccupations.includes(candidateOccId);
}
