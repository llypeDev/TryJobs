import sanitizeHtml from "sanitize-html";

import { JOB_FEED_MEDIUM, type JobLinkMedium } from "@/lib/application-attribution";

import { MIN_DESCRIPTION_LENGTH } from "./limits";

/**
 * Public XML job feeds, pure (no database, no request): turning a workspace's
 * open jobs into the feed formats job sites pull. Each site documents its own:
 *
 * - `generic`: the Indeed-style XML (`<source><publisher>…<job>…`) most job
 *   aggregators without a published format of their own accept.
 * - `indeed`: Indeed's Job Sync XML as an applicant tracking system sends it:
 *   publisher and `sourcename`, ISO 8601 dates, every element in every job,
 *   blank or not, and `indeed-apply-data` when Indeed Apply is on.
 * - `linkedin`: LinkedIn's job XML feed (partnerJobId, applyUrl,
 *   workplaceTypes…), per the LinkedIn "XML feeds development guide".
 * - `jooble`: Jooble's "XML Feed Specifications" (`<jobs><job id>`, link, name,
 *   region, DD.MM.YYYY dates).
 * - `talent`: Talent.com's feed (dateposted, isremote, nested salary, its own
 *   category list) and `talent-apply-data` when Talent Apply is on.
 *
 * Every text value goes into CDATA, so job content can never break the XML.
 * Only what the public career page already shows reaches a feed.
 */

export type JobFeedFormat = "generic" | "indeed" | "linkedin" | "jooble" | "talent";

/**
 * Path of a feed under a board base (`""` for the root site, `/board/<slug>`
 * otherwise). `name` is `jobs` for the generic feed or a job board id.
 */
export function jobFeedPath(boardBase: string, name: string): string {
  return `${boardBase}/feeds/${name}.xml`;
}

/** Why a job open on the career page is not in a feed. */
export type JobFeedExclusion = "optedOut" | "descriptionTooShort" | "missingLocation";

/** The open, public job fields a feed may use. */
export type FeedJob = {
  id: string;
  slug: string;
  title: string;
  description: string;
  requirements: string | null;
  benefits: string | null;
  /** Recruiter sections already sanitised (`renderedContentSections`). */
  sections: { title: string | null; body: string }[];
  department: string | null;
  sector: string | null;
  location: string | null;
  employmentType: "full_time" | "part_time" | "contract" | "internship";
  workplaceType: "remote" | "hybrid" | "onsite";
  experienceLevel: string | null;
  education: string | null;
  keywords: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  salaryPeriod: string | null;
  jobLocationCountry: string | null;
  jobLocationRegion: string | null;
  remoteEligibleCountries: string[];
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  validThrough: Date | null;
  includeInJobFeeds: boolean;
  /** REQ-0001 when the job was created from a requisition. */
  requisitionReference: string | null;
  /**
   * How this job's form looks on a site where candidates apply without leaving
   * it, or null when the job requires something those sites cannot ask for.
   */
  apply: FeedJobApply | null;
};

export type FeedApplyField = "required" | "optional" | "hidden";

export type FeedJobApply = {
  phone: FeedApplyField;
  coverLetter: FeedApplyField;
  resume: FeedApplyField;
  /** Changes with the job's questions, so a site reads a changed form at once. */
  questionsVersion: string;
};

/** Where a site sends applications made on it (Indeed Apply, Talent Apply). */
export type FeedApplyContext = {
  /** The site's public id for this integration (Indeed Apply API token); null when the site has none. */
  clientId: string | null;
  postUrl: string;
  questionsUrl: (job: Pick<FeedJob, "id">, version: string) => string;
};

export type JobFeedContext = {
  /** The hiring company, as on the career page. */
  companyName: string;
  /** The career site's board URL. */
  boardUrl: string;
  /** Canonical public URL of a job page. */
  jobUrl: (slug: string) => string;
  /** Optional feed contact (Indeed `email`, LinkedIn `posterEmail`). */
  contactEmail: string | null;
  /** Numeric LinkedIn company id, when set. */
  linkedinCompanyId: string | null;
  /** Section headings in the career site's language. */
  labels: { requirements: string; benefits: string };
  /** Human salary range in the career site's language, or null. */
  compensation: (job: FeedJob) => string | null;
  /** `utm_source` added to job URLs (null when the reader did not say who it is). */
  utmSource: string | null;
  /** Address of this TryJobs, sent as the publisher's site to Indeed and Talent.com. */
  publisherUrl?: string | null;
  /** Set when candidates can apply on the site this feed is for. */
  apply?: FeedApplyContext | null;
  now: Date;
};

/** The applicant tracking system behind the feed, as Indeed and Talent.com ask for it. */
const PUBLISHER_NAME = "TryJobs";

/** Indeed's limit for the job title, company and location inside `indeed-apply-data`. */
const INDEED_APPLY_MAX_TEXT = 50;

/** LinkedIn's limit for `partnerJobId`. */
const LINKEDIN_MAX_PARTNER_JOB_ID = 40;
const LINKEDIN_MAX_SKILLS = 10;

// ── XML primitives ──────────────────────────────────────────────────────────

/** Characters XML 1.0 forbids, even inside CDATA. */
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

/** A CDATA section; `]]>` inside the value is split so it cannot end it early. */
export function cdata(value: string): string {
  const clean = value.replace(INVALID_XML_CHARS, "");
  return `<![CDATA[${clean.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
}

/** `<name><![CDATA[value]]></name>`, or nothing when the value is empty. */
function element(name: string, value: string | number | null | undefined): string {
  if (value == null) return "";
  const text = String(value).trim();
  if (!text) return "";
  return `<${name}>${cdata(text)}</${name}>`;
}

/** A plain-text element for values that are already safe (numbers, enums). */
function plain(name: string, value: string | number | null | undefined): string {
  if (value == null || value === "") return "";
  const text = String(value).replace(/[<>&]/g, "");
  return `<${name}>${text}</${name}>`;
}

// ── Shared field rules ──────────────────────────────────────────────────────

/** A `?source=` value: lower case letters, digits, `_` and `-`, up to 40. Anything else is ignored. */
export function feedSourceParam(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  return /^[a-z0-9_-]{1,40}$/.test(value) ? value : null;
}

/**
 * The job URL a job site gets: `utm_source` names the site, `utm_medium` says
 * the link came from the integration (its feed, or a post made by hand), so
 * TryJobs can attribute the applications. `siteParams` are what the site itself
 * asks for (Indeed's `source=Indeed`).
 */
export function trackedJobUrl(
  url: string,
  utmSource: string | null,
  utmMedium: JobLinkMedium,
  siteParams: Record<string, string> = {},
): string {
  const parsed = new URL(url);
  if (utmSource) parsed.searchParams.set("utm_source", utmSource);
  parsed.searchParams.set("utm_medium", utmMedium);
  for (const [name, value] of Object.entries(siteParams)) parsed.searchParams.set(name, value);
  return parsed.toString();
}

function feedJobUrl(job: FeedJob, ctx: JobFeedContext, siteParams?: Record<string, string>): string {
  return trackedJobUrl(ctx.jobUrl(job.slug), ctx.utmSource, JOB_FEED_MEDIUM, siteParams);
}

function readableLength(html: string): number {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#0*160;/gi, " ")
    .replace(/\s+/g, " ")
    .trim().length;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** Stored content is HTML when it starts with a tag, else plain text with line breaks. */
function contentHtml(content: string | null | undefined): string {
  const value = (content ?? "").trim();
  if (!value) return "";
  if (value.startsWith("<")) return value;
  return value
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/**
 * The job body as the career page shows it: the description, then the
 * recruiter's sections, or the requirements and benefits when there are none.
 */
export function composeFeedDescription(job: FeedJob, labels: JobFeedContext["labels"]): string {
  const parts = [contentHtml(job.description)];
  if (job.sections.length > 0) {
    for (const section of job.sections) {
      const body = contentHtml(section.body);
      if (!body) continue;
      if (section.title) parts.push(`<h2>${escapeHtml(section.title)}</h2>`);
      parts.push(body);
    }
  } else {
    if (job.requirements?.trim()) {
      parts.push(`<h2>${escapeHtml(labels.requirements)}</h2>`, contentHtml(job.requirements));
    }
    if (job.benefits?.trim()) {
      parts.push(`<h2>${escapeHtml(labels.benefits)}</h2>`, contentHtml(job.benefits));
    }
  }
  return parts.filter(Boolean).join("");
}

/** Basic formatting for Indeed and the aggregators: no media, styles or scripts. */
export function sanitizeForIndeed(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "br", "ul", "ol", "li", "b", "strong", "i", "em", "u", "h2", "h3", "h4", "a"],
    allowedAttributes: { a: ["href"] },
    allowedSchemes: ["http", "https", "mailto"],
  }).trim();
}

/**
 * The tags Indeed documents for `description`: b, strong, em, br, p, ul, li and
 * headings. Numbered lists become bullets, italics become emphasis, and links
 * and underlines keep their text.
 */
export function sanitizeForIndeedSync(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "br", "ul", "li", "b", "strong", "em", "h1", "h2", "h3", "h4", "h5", "h6"],
    allowedAttributes: {},
    transformTags: { ol: "ul", i: "em" },
  }).trim();
}

/** LinkedIn keeps only b, strong, u, i, br, p, ul, li and em; headings become bold paragraphs. */
export function sanitizeForLinkedIn(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["b", "strong", "u", "i", "br", "p", "ul", "li", "em"],
    allowedAttributes: {},
    transformTags: {
      h1: "strong",
      h2: "strong",
      h3: "strong",
      h4: "strong",
      ol: "ul",
    },
  })
    .replace(/<strong>([^<]*)<\/strong>(?=<(?:p|ul)>)/g, "<p><strong>$1</strong></p>")
    .trim();
}

export type FeedLocation = {
  /** The location as written on the job ("Porto Alegre, RS"). */
  display: string | null;
  city: string | null;
  state: string | null;
  /** ISO 3166-1 alpha-2 when known. */
  country: string | null;
};

type FeedJobPlace = Pick<
  FeedJob,
  "location" | "jobLocationCountry" | "jobLocationRegion" | "workplaceType" | "remoteEligibleCountries"
>;

/**
 * A location that starts by saying the job is remote, in the languages of
 * TryJobs, names no city: "Remote", "Remoto (Brasil)", "Home office".
 */
const REMOTE_LOCATION = /^(remote|remoto|remota|à distance|a distancia|télétravail|op afstand|home[ -]?office)\b/i;

/**
 * City, state and country from the job's location text and its structured
 * country and region: "Porto Alegre, RS" → city "Porto Alegre", state "RS".
 */
export function feedLocation(job: FeedJobPlace): FeedLocation {
  const display = job.location?.trim() || null;
  const parts = (display ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const looksRemote = REMOTE_LOCATION.test(parts[0] ?? "");
  const city = parts.length > 0 && !looksRemote ? parts[0] : null;
  const state = job.jobLocationRegion?.trim() || (parts.length >= 2 ? parts[1] : null);
  const countryCode = job.jobLocationCountry?.trim().toUpperCase() || null;
  const remoteCountry = job.workplaceType === "remote" ? (job.remoteEligibleCountries[0]?.toUpperCase() ?? null) : null;
  return {
    display,
    city,
    state: state || null,
    country: countryCode && /^[A-Z]{2}$/.test(countryCode) ? countryCode : remoteCountry,
  };
}

const INDEED_JOB_TYPE: Record<FeedJob["employmentType"], string> = {
  full_time: "fulltime",
  part_time: "parttime",
  contract: "contract",
  internship: "internship",
};

const LINKEDIN_JOB_TYPE: Record<FeedJob["employmentType"], string> = {
  full_time: "FULL_TIME",
  part_time: "PART_TIME",
  contract: "CONTRACT",
  internship: "INTERNSHIP",
};

const LINKEDIN_WORKPLACE: Record<FeedJob["workplaceType"], string> = {
  onsite: "On-site",
  hybrid: "Hybrid",
  remote: "Remote",
};

const LINKEDIN_SALARY_PERIOD: Record<string, string> = {
  annual: "YEARLY",
  monthly: "MONTHLY",
  hourly: "HOURLY",
};

/**
 * LinkedIn experience level, only when the job's free-text level starts with a
 * term that maps cleanly ("Senior", "Pleno", "Internship"…); otherwise none.
 */
export function linkedinExperienceLevel(level: string | null | undefined): string | null {
  const first = (level ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[\/·,;|(]/)[0]
    ?.trim();
  if (!first) return null;
  const table: [RegExp, string][] = [
    [/^(intern|internship|estagio|estagiario|pasantia|pasante|stage|stagiaire|praktikum|stagiair)\b/, "INTERNSHIP"],
    [/^(entry|entry[- ]level|junior|jr\.?|trainee|debutant|einsteiger|beginner)\b/, "ENTRY_LEVEL"],
    [/^associate\b/, "ASSOCIATE"],
    [/^(mid|mid[- ]level|middle|pleno|semi[- ]?senior|senior|sr\.?|confirme|medior)\b/, "MID_SENIOR_LEVEL"],
    [/^(director|diretor|diretora|directora|directeur|directrice|direktor)\b/, "DIRECTOR"],
    [/^(executive|executivo|executiva|ejecutivo|ejecutiva|c-level|vp|vice president)\b/, "EXECUTIVE"],
  ];
  for (const [pattern, code] of table) if (pattern.test(first)) return code;
  return null;
}

/** MM/DD/YYYY in UTC, the date format of LinkedIn feeds. */
export function linkedinDate(date: Date): string {
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${mm}/${dd}/${date.getUTCFullYear()}`;
}

/** Why a job is left out of a feed, or null when it is in. */
export function jobFeedExclusion(job: FeedJob, format: JobFeedFormat, labels: JobFeedContext["labels"]): JobFeedExclusion | null {
  if (!job.includeInJobFeeds) return "optedOut";
  const minDescription = MIN_DESCRIPTION_LENGTH[format];
  if (minDescription && readableLength(composeFeedDescription(job, labels)) < minDescription) {
    return "descriptionTooShort";
  }
  if (format === "linkedin" || format === "talent") {
    const location = feedLocation(job);
    if (job.workplaceType === "remote") {
      if (!location.country && !location.state) return "missingLocation";
    } else if (!location.city || !location.country) {
      return "missingLocation";
    }
  }
  if (format === "jooble" && job.workplaceType !== "remote" && !job.location?.trim()) {
    return "missingLocation";
  }
  return null;
}

/**
 * Whether candidates can apply to this job on the site a feed is for: the job
 * asks for nothing the site cannot collect and, on Indeed, its title fits the
 * limit of Indeed Apply. A job the feed leaves out is not counted here.
 */
export function feedJobTakesApply(job: Pick<FeedJob, "apply" | "title">, format: JobFeedFormat): boolean {
  if (!job.apply) return false;
  return format !== "indeed" || job.title.trim().length <= INDEED_APPLY_MAX_TEXT;
}

// ── Feed builders ───────────────────────────────────────────────────────────

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n';

function genericJob(job: FeedJob, ctx: JobFeedContext): string {
  const location = feedLocation(job);
  const url = feedJobUrl(job, ctx);
  const description = sanitizeForIndeed(composeFeedDescription(job, ctx.labels));
  return [
    "<job>",
    element("title", job.title),
    element("date", (job.publishedAt ?? job.createdAt).toUTCString()),
    element("referencenumber", job.id),
    element("requisitionid", job.requisitionReference ?? job.id),
    element("url", url),
    element("company", ctx.companyName),
    element("sourcename", ctx.companyName),
    element("city", location.city),
    element("state", location.state),
    element("country", location.country),
    element("email", ctx.contactEmail),
    element("description", description),
    element("salary", ctx.compensation(job)),
    element("education", job.education),
    element("jobtype", INDEED_JOB_TYPE[job.employmentType]),
    element("category", job.department ?? job.sector),
    element("experience", job.experienceLevel),
    job.validThrough ? element("expirationdate", job.validThrough.toUTCString()) : "",
    "</job>",
  ].join("");
}

/** Indeed-style XML, for job sites without a format of their own. */
export function buildGenericFeed(jobs: FeedJob[], ctx: JobFeedContext): string {
  const included = jobs.filter((job) => !jobFeedExclusion(job, "generic", ctx.labels));
  return (
    XML_HEADER +
    "<source>" +
    element("publisher", ctx.companyName) +
    element("publisherurl", ctx.boardUrl) +
    element("lastBuildDate", ctx.now.toUTCString()) +
    included.map((job) => genericJob(job, ctx)).join("") +
    "</source>\n"
  );
}

/** `<name><![CDATA[value]]></name>`, kept blank when there is no value. */
function requiredElement(name: string, value: string | number | null | undefined): string {
  return element(name, value) || `<${name}></${name}>`;
}

/** ISO 8601 in UTC without milliseconds: `2026-12-17T12:00:00Z`. */
function isoSeconds(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

const INDEED_REMOTE_TYPE: Record<FeedJob["workplaceType"], string | null> = {
  remote: "Fully remote",
  hybrid: "Hybrid remote",
  onsite: null,
};

/** A fully remote job that names no city: it is open wherever its country or state allows. */
function isRemoteWithoutCity(job: FeedJobPlace, location: FeedLocation): boolean {
  return job.workplaceType === "remote" && !location.city;
}

/**
 * The location as Indeed takes it. A fully remote job that names no city goes
 * out as "Remote" in the city, or with its state alone when it is for residents
 * of one: Indeed refuses "remote" next to a real place. That state is the job's
 * own field, because what follows "Remote" in the location is usually a country
 * or an area ("Remote, LATAM"). In Japan, Indeed asks for both to stay blank.
 */
function indeedLocation(job: FeedJobPlace, location: FeedLocation): FeedLocation {
  if (!isRemoteWithoutCity(job, location)) return location;
  const state = job.jobLocationRegion?.trim() || null;
  return { ...location, city: state || location.country === "JP" ? null : "Remote", state };
}

function indeedLocationElements(job: FeedJobPlace, location: FeedLocation): string[] {
  const { city, state, country } = indeedLocation(job, location);
  return [requiredElement("city", city), requiredElement("state", state), requiredElement("country", country)];
}

/**
 * `indeed-apply-data`: the settings of Indeed Apply for one job, URL-encoded
 * and never empty (docs.indeed.com/indeed-apply/add-indeed-apply). Left out
 * when the job cannot take applications on Indeed, or when its title is longer
 * than Indeed allows there: the title must match `<title>`, so it cannot be cut.
 */
function indeedApplyData(job: FeedJob, ctx: JobFeedContext, location: FeedLocation, url: string): string {
  const apply = ctx.apply;
  if (!apply?.clientId || !job.apply || !feedJobTakesApply(job, "indeed")) return "";
  const { display, city, state, country } = indeedLocation(job, location);
  const place = display ?? [city, state, country].filter(Boolean).join(", ");
  const params = new URLSearchParams({
    "indeed-apply-apiToken": apply.clientId,
    "indeed-apply-jobTitle": job.title.trim(),
    "indeed-apply-jobId": job.id,
    "indeed-apply-jobCompanyName": ctx.companyName.trim().slice(0, INDEED_APPLY_MAX_TEXT),
    "indeed-apply-jobLocation": (place || "Remote").slice(0, INDEED_APPLY_MAX_TEXT),
    "indeed-apply-jobUrl": url,
    "indeed-apply-postUrl": apply.postUrl,
    "indeed-apply-questions": apply.questionsUrl(job, job.apply.questionsVersion),
    "indeed-apply-name": "firstlastname",
    "indeed-apply-phone": job.apply.phone,
    "indeed-apply-coverletter": job.apply.coverLetter,
    "indeed-apply-resume": job.apply.resume,
  });
  return `<indeed-apply-data>${cdata(params.toString())}</indeed-apply-data>`;
}

function indeedJob(job: FeedJob, ctx: JobFeedContext): string {
  const location = feedLocation(job);
  const url = feedJobUrl(job, ctx, { source: "Indeed" });
  return [
    "<job>",
    requiredElement("title", job.title),
    requiredElement("date", isoSeconds(job.publishedAt ?? job.createdAt)),
    requiredElement("referencenumber", job.id),
    requiredElement("requisitionid", job.requisitionReference ?? job.id),
    requiredElement("url", url),
    requiredElement("company", ctx.companyName),
    requiredElement("sourcename", ctx.companyName),
    ...indeedLocationElements(job, location),
    requiredElement("email", ctx.contactEmail),
    requiredElement("description", sanitizeForIndeedSync(composeFeedDescription(job, ctx.labels))),
    requiredElement("salary", ctx.compensation(job)),
    requiredElement("education", job.education),
    requiredElement("jobtype", INDEED_JOB_TYPE[job.employmentType]),
    requiredElement("category", job.department ?? job.sector),
    requiredElement("experience", job.experienceLevel),
    requiredElement("expirationdate", job.validThrough?.toISOString().slice(0, 10)),
    requiredElement("remotetype", INDEED_REMOTE_TYPE[job.workplaceType]),
    requiredElement("lastactivitydate", isoSeconds(job.updatedAt)),
    indeedApplyData(job, ctx, location, url),
    "</job>",
  ].join("");
}

/** Indeed Job Sync XML (docs.indeed.com/job-sync-xml/xml-feed). */
export function buildIndeedFeed(jobs: FeedJob[], ctx: JobFeedContext): string {
  const included = jobs.filter((job) => !jobFeedExclusion(job, "indeed", ctx.labels));
  return (
    XML_HEADER +
    "<source>" +
    element("publisher", PUBLISHER_NAME) +
    element("publisherurl", ctx.publisherUrl) +
    included.map((job) => indeedJob(job, ctx)).join("") +
    "</source>\n"
  );
}

/** DD.MM.YYYY in UTC, the date format of Jooble feeds. */
export function joobleDate(date: Date): string {
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${date.getUTCFullYear()}`;
}

const JOOBLE_JOB_TYPE: Record<FeedJob["employmentType"], string> = {
  full_time: "full-time",
  part_time: "part-time",
  contract: "contract",
  internship: "internship",
};

function joobleJob(job: FeedJob, ctx: JobFeedContext): string {
  const location = feedLocation(job);
  return [
    `<job id="${job.id.replace(/[^A-Za-z0-9_-]/g, "")}">`,
    element("link", feedJobUrl(job, ctx)),
    element("name", job.title),
    element("region", location.display ?? location.state ?? location.country ?? "Remote"),
    element("salary", ctx.compensation(job)),
    element("description", sanitizeForIndeed(composeFeedDescription(job, ctx.labels))),
    element("company", ctx.companyName),
    plain("pubdate", joobleDate(job.publishedAt ?? job.createdAt)),
    plain("updated", joobleDate(job.updatedAt)),
    job.validThrough ? plain("expire", joobleDate(job.validThrough)) : "",
    plain("jobtype", JOOBLE_JOB_TYPE[job.employmentType]),
    element("email", ctx.contactEmail),
    "</job>",
  ].join("");
}

/** Jooble XML (jooble.org/files/xml_feed_specifications.pdf). */
export function buildJoobleFeed(jobs: FeedJob[], ctx: JobFeedContext): string {
  const included = jobs.filter((job) => !jobFeedExclusion(job, "jooble", ctx.labels));
  return `${XML_HEADER}<jobs>${included.map((job) => joobleJob(job, ctx)).join("")}</jobs>\n`;
}

const TALENT_JOB_TYPE: Record<FeedJob["employmentType"], string> = {
  full_time: "Full time",
  part_time: "Part time",
  contract: "Contract",
  internship: "Internship",
};

const TALENT_SALARY_PERIOD: Record<string, string> = {
  annual: "year",
  monthly: "month",
  hourly: "hour",
};

/** `MM-dd-yyyyTHH:mm:ssZ`, the format Talent.com asks for expiry dates only. */
function talentExpiry(date: Date): string {
  const iso = isoSeconds(date);
  return `${iso.slice(5, 7)}-${iso.slice(8, 10)}-${iso.slice(0, 4)}${iso.slice(10)}`;
}

function talentSalary(job: FeedJob): string {
  const period = job.salaryPeriod ? TALENT_SALARY_PERIOD[job.salaryPeriod] : undefined;
  const currency = job.currency?.trim().toUpperCase();
  if (job.salaryMin == null || job.salaryMax == null || !period || !currency || !/^[A-Z]{3}$/.test(currency)) {
    return "";
  }
  return `<salary>${element("salary_max", job.salaryMax)}${element("salary_min", job.salaryMin)}${element("salary_currency", currency)}${element("period", period)}${element("type", "BASE_SALARY")}</salary>`;
}

/** The only categories Talent.com reads (talent.com/integrations, "Job Categories section"). */
const TALENT_CATEGORIES = [
  "Accounting", "Administration", "Agriculture", "Arts", "Computer", "Construction", "Consulting",
  "Customer Service", "Education", "Engineering", "Finance", "Food Industry", "Healthcare", "Hospitality",
  "Human Resources", "Insurance", "IT", "Legal", "Logistics", "Manufacturing", "Marketing", "Media",
  "Multimedia", "Nursing", "Physicians", "Sales", "Scientific", "Security", "Services", "Skilled Labor",
  "Social Care", "Telecommunications", "Training", "Transportation", "Travel", "Retail", "Warehouse",
] as const;

/** Common department names in Portuguese and Spanish for the same categories. */
const TALENT_CATEGORY_ALIASES: Record<string, (typeof TALENT_CATEGORIES)[number]> = {
  contabilidade: "Accounting", contabilidad: "Accounting",
  administracao: "Administration", administrativo: "Administration", administracion: "Administration",
  agricultura: "Agriculture", agronegocio: "Agriculture",
  artes: "Arts",
  construcao: "Construction", construccion: "Construction", obras: "Construction",
  consultoria: "Consulting",
  atendimento: "Customer Service", "atendimento ao cliente": "Customer Service", "atencion al cliente": "Customer Service", sac: "Customer Service",
  educacao: "Education", educacion: "Education", ensino: "Education",
  engenharia: "Engineering", ingenieria: "Engineering",
  financeiro: "Finance", financas: "Finance", finanzas: "Finance",
  alimentacao: "Food Industry", alimentos: "Food Industry",
  saude: "Healthcare", salud: "Healthcare",
  hotelaria: "Hospitality", hospitalidade: "Hospitality", hosteleria: "Hospitality",
  "recursos humanos": "Human Resources", rh: "Human Resources", rrhh: "Human Resources", "gente e gestao": "Human Resources",
  seguros: "Insurance",
  ti: "IT", tecnologia: "IT", "tecnologia da informacao": "IT", informatica: "IT",
  juridico: "Legal", legal: "Legal",
  logistica: "Logistics",
  producao: "Manufacturing", manufatura: "Manufacturing", industria: "Manufacturing", fabrica: "Manufacturing",
  marketing: "Marketing",
  midia: "Media", comunicacao: "Media",
  enfermagem: "Nursing", enfermeria: "Nursing",
  vendas: "Sales", comercial: "Sales", ventas: "Sales",
  seguranca: "Security", seguridad: "Security",
  servicos: "Services", servicios: "Services",
  telecomunicacoes: "Telecommunications", telecomunicaciones: "Telecommunications",
  treinamento: "Training", capacitacion: "Training",
  transporte: "Transportation", transportes: "Transportation",
  turismo: "Travel", viagens: "Travel",
  varejo: "Retail", loja: "Retail", lojas: "Retail",
  estoque: "Warehouse", deposito: "Warehouse", armazem: "Warehouse", almoxarifado: "Warehouse",
};

/** The Talent.com category for a job's department or sector, or null when none fits. */
export function talentCategory(...names: (string | null | undefined)[]): string | null {
  for (const name of names) {
    const key = (name ?? "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
    if (!key) continue;
    const exact = TALENT_CATEGORIES.find((category) => category.toLowerCase() === key);
    if (exact) return exact;
    if (TALENT_CATEGORY_ALIASES[key]) return TALENT_CATEGORY_ALIASES[key];
  }
  return null;
}

/** `talent-apply-data`: where Talent.com sends applications and reads the form, URL-encoded. */
function talentApplyData(job: FeedJob, ctx: JobFeedContext): string {
  if (!ctx.apply || !job.apply) return "";
  const data =
    `talent-apply-posturl=${encodeURIComponent(ctx.apply.postUrl)}` +
    `&talent-apply-questions=${encodeURIComponent(ctx.apply.questionsUrl(job, job.apply.questionsVersion))}`;
  return `<talent-apply-data>${cdata(data)}</talent-apply-data>`;
}

function talentJob(job: FeedJob, ctx: JobFeedContext): string {
  const location = feedLocation(job);
  return [
    "<job>",
    element("title", job.title),
    element("company", ctx.companyName),
    requiredElement("city", location.city),
    requiredElement("state", location.state),
    requiredElement("country", location.country),
    element("dateposted", isoSeconds(job.publishedAt ?? job.createdAt)),
    job.validThrough ? element("expirationdate", talentExpiry(job.validThrough)) : "",
    element("referencenumber", job.id),
    element("url", feedJobUrl(job, ctx, { source: "talent" })),
    element("description", sanitizeForIndeed(composeFeedDescription(job, ctx.labels))),
    talentSalary(job),
    element("jobtype", TALENT_JOB_TYPE[job.employmentType]),
    element("category", talentCategory(job.department, job.sector)),
    element("isremote", job.workplaceType === "remote" ? "yes" : "no"),
    talentApplyData(job, ctx),
    "</job>",
  ].join("");
}

/** Talent.com XML (talent.com/integrations). */
export function buildTalentFeed(jobs: FeedJob[], ctx: JobFeedContext): string {
  const included = jobs.filter((job) => !jobFeedExclusion(job, "talent", ctx.labels));
  return (
    XML_HEADER +
    "<source>" +
    element("publisher", PUBLISHER_NAME) +
    element("publisherurl", ctx.publisherUrl) +
    element("lastbuilddate", isoSeconds(ctx.now)) +
    included.map((job) => talentJob(job, ctx)).join("") +
    "</source>\n"
  );
}

function linkedinSalary(job: FeedJob): string {
  const period = job.salaryPeriod ? LINKEDIN_SALARY_PERIOD[job.salaryPeriod] : undefined;
  const currency = job.currency?.trim().toUpperCase();
  if (job.salaryMin == null || job.salaryMax == null || !period || !currency || !/^[A-Z]{3}$/.test(currency)) {
    return "";
  }
  const bound = (name: string, amount: number) =>
    `<${name}>${plain("amount", Math.round(amount))}${plain("currencyCode", currency)}</${name}>`;
  return `<salaries><salary>${bound("highEnd", job.salaryMax)}${bound("lowEnd", job.salaryMin)}${plain("period", period)}${plain("type", "BASE_SALARY")}</salary></salaries>`;
}

function linkedinJob(job: FeedJob, ctx: JobFeedContext): string {
  const location = feedLocation(job);
  const skills = job.keywords.map((skill) => skill.trim()).filter(Boolean).slice(0, LINKEDIN_MAX_SKILLS);
  const companyId = ctx.linkedinCompanyId && /^\d+$/.test(ctx.linkedinCompanyId) ? ctx.linkedinCompanyId : null;
  const experience = linkedinExperienceLevel(job.experienceLevel);
  return [
    "<job>",
    element("partnerJobId", job.id.slice(0, LINKEDIN_MAX_PARTNER_JOB_ID)),
    element("company", ctx.companyName),
    companyId ? plain("companyId", companyId) : "",
    element("title", job.title),
    element("description", sanitizeForLinkedIn(composeFeedDescription(job, ctx.labels))),
    element("applyUrl", feedJobUrl(job, ctx)),
    element("location", location.display),
    element("city", location.city),
    element("state", location.state),
    element("country", location.country),
    plain("workplaceTypes", LINKEDIN_WORKPLACE[job.workplaceType]),
    plain("jobtype", LINKEDIN_JOB_TYPE[job.employmentType]),
    experience ? plain("experienceLevel", experience) : "",
    linkedinSalary(job),
    plain("listDate", linkedinDate(job.publishedAt ?? job.createdAt)),
    job.validThrough ? plain("expirationDate", linkedinDate(job.validThrough)) : "",
    element("posterEmail", ctx.contactEmail),
    skills.length > 0 ? `<skills>${skills.map((skill) => element("skill", skill)).join("")}</skills>` : "",
    "</job>",
  ].join("");
}

/** LinkedIn job XML (XML feeds development guide). */
export function buildLinkedInFeed(jobs: FeedJob[], ctx: JobFeedContext): string {
  const included = jobs.filter((job) => !jobFeedExclusion(job, "linkedin", ctx.labels));
  return (
    XML_HEADER +
    "<source>" +
    element("lastBuildDate", ctx.now.toUTCString()) +
    element("publisherUrl", ctx.boardUrl) +
    element("publisher", ctx.companyName) +
    plain("expectedJobCount", included.length) +
    included.map((job) => linkedinJob(job, ctx)).join("") +
    "</source>\n"
  );
}

const BUILDERS: Record<JobFeedFormat, (jobs: FeedJob[], ctx: JobFeedContext) => string> = {
  generic: buildGenericFeed,
  indeed: buildIndeedFeed,
  linkedin: buildLinkedInFeed,
  jooble: buildJoobleFeed,
  talent: buildTalentFeed,
};

export function buildJobFeed(format: JobFeedFormat, jobs: FeedJob[], ctx: JobFeedContext): string {
  return BUILDERS[format](jobs, ctx);
}

export type FeedLocationPart = "city" | "state" | "country";

/**
 * The jobs in the Indeed feed whose place is incomplete, and what is missing.
 * They stay in the feed, because Indeed refuses one that leaves jobs out, but by
 * default it does not show them for free. A fully remote job that names no city
 * needs only its country.
 */
export function incompleteIndeedLocations(jobs: FeedJob[], labels: JobFeedContext["labels"]) {
  return jobs.flatMap((job) => {
    if (jobFeedExclusion(job, "indeed", labels)) return [];
    const location = feedLocation(job);
    const needed: FeedLocationPart[] = isRemoteWithoutCity(job, location) ? ["country"] : ["city", "state", "country"];
    const missing = needed.filter((part) => !location[part]);
    return missing.length > 0 ? [{ id: job.id, title: job.title, missing }] : [];
  });
}

/** How many jobs a feed lists and which are left out, for the settings panels. */
export function summarizeJobFeed(format: JobFeedFormat, jobs: FeedJob[], labels: JobFeedContext["labels"]) {
  const excluded = jobs.flatMap((job) => {
    const reason = jobFeedExclusion(job, format, labels);
    return reason ? [{ id: job.id, title: job.title, reason }] : [];
  });
  return { included: jobs.length - excluded.length, excluded };
}
