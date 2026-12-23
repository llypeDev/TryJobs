import { z } from "zod";

import { defaultLocale, isLocale } from "@/i18n/config";

/**
 * Hiring compliance settings: voluntary self-identification and the notices a
 * workspace shows on its job pages and application forms.
 *
 * The workspace settings live under `compliance` in the career page config
 * JSON (no extra column); a job can override them in its application config.
 * Shared by server and client, so it stays free of server-only imports.
 */

/** The question sets on offer, in the order the settings page lists them. */
export const SELF_ID_REGIONS = ["br", "us", "uk", "ca", "custom"] as const;
export type SelfIdRegion = (typeof SELF_ID_REGIONS)[number];
/** A ready-made set, as opposed to the workspace's own wording. */
export type SelfIdPreset = Exclude<SelfIdRegion, "custom">;

/** The four columns of `candidate_demographics` a self-identification answer can fill. */
export const SELF_ID_DIMENSIONS = ["gender", "ethnicity", "disability", "veteranStatus"] as const;
export type SelfIdDimension = (typeof SELF_ID_DIMENSIONS)[number];

export const NOTICE_KINDS = ["eeo", "payTransparency", "aiInHiring", "accommodation", "privacy"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const NOTICE_PLACEMENTS = ["job", "form", "both"] as const;
export type NoticePlacement = (typeof NOTICE_PLACEMENTS)[number];

export const MAX_CUSTOM_OPTIONS = 20;
export const MAX_NOTICE_LENGTH = 4000;

export type CustomSelfIdQuestion = {
  enabled: boolean;
  question: string;
  options: string[];
};

export type SelfIdentificationSettings = {
  /** Workspace default; each job can switch it on or off for itself. */
  enabled: boolean;
  region: SelfIdRegion;
  /** Topics of a ready-made set the workspace chose not to ask about. */
  skipped: SelfIdDimension[];
  /** Used when `region` is `custom`. */
  custom: Record<SelfIdDimension, CustomSelfIdQuestion>;
};

export type NoticeSettings = {
  /** Shown on every job unless the job turns it off. */
  enabled: boolean;
  text: string;
  placement: NoticePlacement;
};

export type HiringComplianceSettings = {
  selfIdentification: SelfIdentificationSettings;
  notices: Record<NoticeKind, NoticeSettings>;
};

/** Per-job overrides stored in the job's application config. Absent = follow the workspace. */
export type JobComplianceOverrides = {
  selfIdentification?: boolean;
  notices?: Partial<Record<NoticeKind, boolean>>;
};

/** Starting text of the custom questions, in the default language. The workspace edits it before using it. */
export const DEFAULT_CUSTOM_QUESTIONS: Record<SelfIdDimension, CustomSelfIdQuestion> = {
  gender: { enabled: true, question: "Qual é o seu gênero?", options: ["Mulher", "Homem", "Não binário"] },
  ethnicity: { enabled: false, question: "Qual é a sua cor ou raça?", options: [] },
  disability: { enabled: false, question: "Você é uma pessoa com deficiência (PCD)?", options: ["Sim", "Não"] },
  veteranStatus: { enabled: false, question: "Você é veterano das Forças Armadas?", options: ["Sim", "Não"] },
};

export const DEFAULT_NOTICE_PLACEMENT: Record<NoticeKind, NoticePlacement> = {
  eeo: "both",
  payTransparency: "job",
  aiInHiring: "both",
  accommodation: "both",
  privacy: "form",
};

/**
 * The question set of a workspace that never chose one, from the language of
 * its career site: Brazil's for Portuguese, which is also the default language.
 */
export function defaultSelfIdRegion(careerSiteLanguage?: unknown): SelfIdPreset {
  const language =
    typeof careerSiteLanguage === "string" && isLocale(careerSiteLanguage) ? careerSiteLanguage : defaultLocale;
  return language === "pt-BR" ? "br" : "us";
}

export const defaultHiringComplianceSettings: HiringComplianceSettings = {
  selfIdentification: {
    enabled: false,
    region: defaultSelfIdRegion(),
    skipped: [],
    custom: DEFAULT_CUSTOM_QUESTIONS,
  },
  notices: {
    eeo: { enabled: false, text: "", placement: DEFAULT_NOTICE_PLACEMENT.eeo },
    payTransparency: { enabled: false, text: "", placement: DEFAULT_NOTICE_PLACEMENT.payTransparency },
    aiInHiring: { enabled: false, text: "", placement: DEFAULT_NOTICE_PLACEMENT.aiInHiring },
    accommodation: { enabled: false, text: "", placement: DEFAULT_NOTICE_PLACEMENT.accommodation },
    privacy: { enabled: false, text: "", placement: DEFAULT_NOTICE_PLACEMENT.privacy },
  },
};

const customQuestionSchema = (fallback: CustomSelfIdQuestion) =>
  z
    .object({
      enabled: z.boolean().default(fallback.enabled),
      question: z.string().trim().min(1).max(200).catch(fallback.question).default(fallback.question),
      options: z
        .array(z.string().trim().min(1).max(120))
        .max(MAX_CUSTOM_OPTIONS)
        .transform((options) => Array.from(new Set(options)))
        .default(fallback.options),
    })
    .catch(fallback)
    .default(fallback);

const noticeSchema = (kind: NoticeKind) =>
  z
    .object({
      enabled: z.boolean().default(false),
      text: z.string().trim().max(MAX_NOTICE_LENGTH).default(""),
      placement: z.enum(NOTICE_PLACEMENTS).default(DEFAULT_NOTICE_PLACEMENT[kind]),
    })
    .catch(defaultHiringComplianceSettings.notices[kind])
    .default(defaultHiringComplianceSettings.notices[kind]);

export const hiringComplianceSettingsSchema = z.object({
  selfIdentification: z
    .object({
      enabled: z.boolean().default(false),
      region: z.enum(SELF_ID_REGIONS).catch(defaultSelfIdRegion()).default(defaultSelfIdRegion()),
      skipped: z
        .array(z.enum(SELF_ID_DIMENSIONS))
        .transform((skipped) => SELF_ID_DIMENSIONS.filter((dimension) => skipped.includes(dimension)))
        .catch([])
        .default([]),
      custom: z
        .object({
          gender: customQuestionSchema(DEFAULT_CUSTOM_QUESTIONS.gender),
          ethnicity: customQuestionSchema(DEFAULT_CUSTOM_QUESTIONS.ethnicity),
          disability: customQuestionSchema(DEFAULT_CUSTOM_QUESTIONS.disability),
          veteranStatus: customQuestionSchema(DEFAULT_CUSTOM_QUESTIONS.veteranStatus),
        })
        .default(DEFAULT_CUSTOM_QUESTIONS),
    })
    .catch(defaultHiringComplianceSettings.selfIdentification)
    .default(defaultHiringComplianceSettings.selfIdentification),
  notices: z
    .object({
      eeo: noticeSchema("eeo"),
      payTransparency: noticeSchema("payTransparency"),
      aiInHiring: noticeSchema("aiInHiring"),
      accommodation: noticeSchema("accommodation"),
      privacy: noticeSchema("privacy"),
    })
    .default(defaultHiringComplianceSettings.notices),
});

const chosenRegionSchema = z.object({
  selfIdentification: z.object({ region: z.enum(SELF_ID_REGIONS) }),
});

/**
 * Read the compliance settings out of a stored career page config (any shape).
 * Until the workspace chooses a question set, it gets the one that goes with
 * the language of its career site.
 */
export function readHiringComplianceSettings(careerPageConfig: unknown): HiringComplianceSettings {
  const config: { compliance?: unknown; language?: unknown } =
    careerPageConfig && typeof careerPageConfig === "object" ? careerPageConfig : {};
  const parsed = hiringComplianceSettingsSchema.safeParse(config.compliance ?? {});
  const settings = parsed.success ? parsed.data : defaultHiringComplianceSettings;
  if (chosenRegionSchema.safeParse(config.compliance).success) return settings;
  return {
    ...settings,
    selfIdentification: { ...settings.selfIdentification, region: defaultSelfIdRegion(config.language) },
  };
}

export const jobComplianceOverridesSchema = z
  .object({
    selfIdentification: z.boolean().optional(),
    notices: z
      .object({
        eeo: z.boolean().optional(),
        payTransparency: z.boolean().optional(),
        aiInHiring: z.boolean().optional(),
        accommodation: z.boolean().optional(),
        privacy: z.boolean().optional(),
      })
      .optional(),
  })
  .transform((value): JobComplianceOverrides => {
    const notices = Object.fromEntries(
      NOTICE_KINDS.flatMap((kind) =>
        typeof value.notices?.[kind] === "boolean" ? [[kind, value.notices[kind]]] : [],
      ),
    ) as Partial<Record<NoticeKind, boolean>>;
    return {
      ...(typeof value.selfIdentification === "boolean"
        ? { selfIdentification: value.selfIdentification }
        : {}),
      ...(Object.keys(notices).length > 0 ? { notices } : {}),
    };
  });

export function parseJobComplianceOverrides(value: unknown): JobComplianceOverrides {
  const parsed = jobComplianceOverridesSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : {};
}

/** Whether a job asks the self-identification questions. */
export function isSelfIdentificationEnabled(
  settings: HiringComplianceSettings,
  overrides: JobComplianceOverrides | undefined,
): boolean {
  return overrides?.selfIdentification ?? settings.selfIdentification.enabled;
}

export type ResolvedNotice = { kind: NoticeKind; text: string };

/**
 * The notices a job shows in one place (`job` page or application `form`): on
 * for the job (its own switch, else the workspace default), written, and
 * placed there.
 */
export function resolveNotices(
  settings: HiringComplianceSettings,
  overrides: JobComplianceOverrides | undefined,
  where: "job" | "form",
): ResolvedNotice[] {
  return NOTICE_KINDS.flatMap((kind) => {
    const notice = settings.notices[kind];
    const on = overrides?.notices?.[kind] ?? notice.enabled;
    if (!on || !notice.text.trim()) return [];
    if (notice.placement !== "both" && notice.placement !== where) return [];
    return [{ kind, text: notice.text.trim() }];
  });
}
