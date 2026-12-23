import type { JobFeedFormat } from "@/features/job-feeds/build";

/**
 * The job sites shown one by one in Settings → Integrations, and how each one
 * really takes jobs:
 *
 * - `feed`: the site reads an XML feed. Each has its own address, in the
 *   format the site documents, with its applications attributed to it.
 * - `automatic`: nothing to send; the site finds the career page by itself.
 * - `manual`: the site offers no way in for other recruiting systems, so a
 *   person posts the job there with the text and the tracked link we prepare.
 *
 * An id is also the `applications.source` key (see application-attribution).
 * Free of server-only imports: the settings panel uses it too.
 */

export const JOB_BOARD_IDS = [
  "linkedin",
  "infojobs",
  "indeed",
  "catho",
  "google",
  "jooble",
  "adzuna",
  "talentcom",
  "careerjet",
  "jobrapido",
  "jobted",
  "trampos",
  "riovagas",
  "symplicity",
  "yduqs",
] as const;

export type JobBoardId = (typeof JOB_BOARD_IDS)[number];
export type JobBoardMode = "feed" | "automatic" | "manual";
export type JobBoardField = "contactEmail" | "companyId" | "accountUrl";

export type JobBoardDefinition = {
  id: JobBoardId;
  /** Brand name, not translated. */
  name: string;
  mode: JobBoardMode;
  /** XML format the site reads (`feed` only). */
  format?: JobFeedFormat;
  /** Settings the site uses, in display order. */
  fields: readonly JobBoardField[];
  /** Fields that must be filled in before the site can be turned on. */
  required: readonly JobBoardField[];
  /** Message key (`features.jobBoards.notes.*`) with this site's conditions. */
  note: string;
  /** Where the next step happens: send the feed, or post the job. */
  actionUrl: string;
  /** The site's own instructions, when it publishes them. */
  docsUrl?: string;
  /**
   * Candidates can apply without leaving the site, which then posts each
   * application to TryJobs: Indeed Apply (signed with a secret) or Talent Apply.
   */
  apply?: "indeed" | "talent";
};

export type JobBoardApplyKind = NonNullable<JobBoardDefinition["apply"]>;

export const JOB_BOARDS: readonly JobBoardDefinition[] = [
  {
    id: "linkedin",
    name: "LinkedIn",
    mode: "feed",
    format: "linkedin",
    fields: ["companyId", "contactEmail"],
    required: ["companyId", "contactEmail"],
    note: "linkedin",
    actionUrl: "https://learn.microsoft.com/en-us/linkedin/talent/job-postings/xml-feeds",
    docsUrl: "https://learn.microsoft.com/en-us/linkedin/talent/job-postings/xml-feeds-development-guide",
  },
  {
    id: "infojobs",
    name: "InfoJobs",
    mode: "manual",
    fields: ["accountUrl"],
    required: [],
    note: "manual",
    actionUrl: "https://www.infojobs.com.br/anunciar-vaga-de-emprego-gratis.aspx",
  },
  {
    id: "indeed",
    name: "Indeed",
    mode: "feed",
    format: "indeed",
    fields: ["contactEmail"],
    required: ["contactEmail"],
    note: "indeed",
    actionUrl: "https://www.indeed.com/help/employers/contact/form",
    docsUrl: "https://docs.indeed.com/job-sync-xml/xml-feed",
    apply: "indeed",
  },
  {
    id: "catho",
    name: "Catho",
    mode: "manual",
    fields: ["accountUrl"],
    required: [],
    note: "manual",
    actionUrl: "https://www.catho.com.br/empresas/anunciar-vaga/",
  },
  {
    id: "google",
    name: "Google for Jobs",
    mode: "automatic",
    fields: [],
    required: [],
    note: "google",
    actionUrl: "https://search.google.com/search-console",
    docsUrl: "https://developers.google.com/search/docs/appearance/structured-data/job-posting",
  },
  {
    id: "jooble",
    name: "Jooble",
    mode: "feed",
    format: "jooble",
    fields: ["contactEmail"],
    required: [],
    note: "jooble",
    actionUrl: "https://br.jooble.org/partner/ppc",
    docsUrl: "https://br.jooble.org/files/xml_feed_specifications.pdf",
  },
  {
    id: "adzuna",
    name: "Adzuna",
    mode: "feed",
    format: "generic",
    fields: ["contactEmail"],
    required: [],
    note: "adzuna",
    actionUrl: "https://www.adzuna.com.br/contact-us.html",
  },
  {
    id: "talentcom",
    name: "Talent.com",
    mode: "feed",
    format: "talent",
    fields: [],
    required: [],
    note: "talentcom",
    actionUrl: "https://www.talent.com/integrations",
    docsUrl: "https://www.talent.com/integrations",
    apply: "talent",
  },
  {
    id: "careerjet",
    name: "Careerjet",
    mode: "feed",
    format: "generic",
    fields: ["contactEmail"],
    required: [],
    note: "careerjet",
    actionUrl: "https://www.careerjet.com/recruiter/indexing",
  },
  {
    id: "jobrapido",
    name: "Jobrapido",
    mode: "feed",
    format: "generic",
    fields: ["contactEmail"],
    required: [],
    note: "onRequest",
    actionUrl: "https://corporate.jobrapido.com/",
  },
  {
    id: "jobted",
    name: "Jobted",
    mode: "feed",
    format: "generic",
    fields: ["contactEmail"],
    required: [],
    note: "onRequest",
    actionUrl: "https://br.jobted.com/content/contacts",
  },
  {
    id: "trampos",
    name: "trampos",
    mode: "manual",
    fields: ["accountUrl"],
    required: [],
    note: "manual",
    actionUrl: "https://trampos.co/",
  },
  {
    id: "riovagas",
    name: "Riovagas",
    mode: "manual",
    fields: ["accountUrl"],
    required: [],
    note: "manual",
    actionUrl: "https://riovagas.com.br/vagas/",
  },
  {
    id: "symplicity",
    name: "Symplicity",
    mode: "manual",
    fields: ["accountUrl"],
    required: [],
    note: "university",
    actionUrl: "https://www.symplicity.com/",
  },
  {
    id: "yduqs",
    name: "YDUQS",
    mode: "manual",
    fields: ["accountUrl"],
    required: [],
    note: "university",
    actionUrl: "https://www.yduqs.com.br/",
  },
];

/**
 * How far back the integration pages count applications: recent enough to say
 * whether a site is bringing people now. Reports covers any other period.
 */
export const RECEIVED_WINDOW_DAYS = 90;

const BY_ID = new Map<string, JobBoardDefinition>(JOB_BOARDS.map((board) => [board.id, board]));

export function getJobBoard(id: string): JobBoardDefinition | undefined {
  return BY_ID.get(id);
}

/** The board behind a feed file name (`jooble.xml`), or null when there is no such feed. */
export function jobBoardFromFeedFile(file: string): (JobBoardDefinition & { format: JobFeedFormat }) | null {
  const board = file.endsWith(".xml") ? getJobBoard(file.slice(0, -4)) : undefined;
  return board?.mode === "feed" && board.format ? { ...board, format: board.format } : null;
}

export type JobBoardSettings = {
  enabled: boolean;
  contactEmail: string | null;
  companyId: string | null;
  accountUrl: string | null;
  lastReadAt: Date | null;
  lastReadBy: string | null;
  /** Candidates apply on the site (Indeed Apply, Talent Apply). */
  applyEnabled: boolean;
  /** The site's public id for this integration (Indeed Apply API token). */
  applyClientId: string | null;
  /** A signing secret is stored. The secret itself never leaves the server. */
  applyHasSecret: boolean;
};

/** Path that takes applications made on a job site. */
export function jobBoardApplyPath(board: JobBoardId, workspaceSlug: string): string {
  return `/api/job-boards/${board}/apply/${encodeURIComponent(workspaceSlug)}`;
}

/** Path of the form (the job's questions) a job site shows when candidates apply there. */
export function jobBoardQuestionsPath(board: JobBoardId, workspaceSlug: string, jobId: string, version: string): string {
  return `${jobBoardApplyPath(board, workspaceSlug)}/questions/${encodeURIComponent(jobId)}?v=${encodeURIComponent(version)}`;
}

/**
 * Whether a site's feed can carry "apply on the site" data: the feed and the
 * option are on, and the site's credentials, when it uses them, are stored.
 */
export function jobBoardApplyReady(
  board: Pick<JobBoardDefinition, "apply">,
  settings: Pick<JobBoardSettings, "enabled" | "applyEnabled" | "applyClientId" | "applyHasSecret">,
): boolean {
  if (!board.apply || !settings.enabled || !settings.applyEnabled) return false;
  return board.apply === "talent" || Boolean(settings.applyClientId && settings.applyHasSecret);
}

/**
 * What the card and the panel say about a site. `waiting` is a feed that is on
 * but that the site has not read yet, so nobody mistakes "on" for "published".
 */
export type JobBoardStatus = "off" | "waiting" | "reading" | "manual" | "automatic";

export function jobBoardStatus(
  board: Pick<JobBoardDefinition, "mode">,
  settings: Pick<JobBoardSettings, "enabled" | "lastReadAt">,
): JobBoardStatus {
  if (board.mode === "automatic") return "automatic";
  if (!settings.enabled) return "off";
  if (board.mode === "manual") return "manual";
  return settings.lastReadAt ? "reading" : "waiting";
}

/**
 * The crawler behind a feed request ("JoobleBot"), or null when a person
 * opened the address in a browser, which must not count as the site reading it.
 */
export function feedReaderName(headers: Pick<Headers, "get">): string | null {
  // The address is public: look at a bounded part of whatever was sent.
  const agent = (headers.get("user-agent") ?? "").slice(0, 300).trim();
  const bot = agent.match(/[A-Za-z0-9_.-]*(?:bot|crawler|spider|feed)[A-Za-z0-9_-]*/i)?.[0];
  if (bot) return bot.slice(0, 80);
  if (headers.get("sec-fetch-mode") || /^Mozilla\//.test(agent)) return null;
  return (agent.split(/[\s/]/)[0] || "unknown").slice(0, 80);
}
