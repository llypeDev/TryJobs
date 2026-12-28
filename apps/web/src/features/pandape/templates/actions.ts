"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isDemoMode } from "@tryjobs/config";

import { requireTemplateScope, templateManageable, type TemplateScope } from "@/features/job-templates/data";
import {
  MAX_ROLE_CODE,
  MAX_TEMPLATE_NAME,
  MAX_TEMPLATE_TITLE,
} from "@/features/job-templates/shared";
import { parseTemplateStages } from "@/features/job-templates/stages";
import { jobTitleKey } from "@/features/job-templates/title";
import {
  MAX_JOB_QUESTIONS,
  MAX_SECTION_TITLE,
  parseJobApplicationQuestionsStrict,
} from "@/features/jobs/config";
import { listWorkspaceDepartments } from "@/features/jobs/data";
import { resolveCanonicalDepartment } from "@/features/jobs/department";
import { can } from "@/features/workspaces/permissions-server";
import { getTranslations } from "@/i18n/server";
import { EMPLOYMENT_TYPES, WORKPLACE_TYPES } from "@/lib/enum-labels";
import { createLogger } from "@/lib/logger";

import { createPandapeClient, PandapeApiError, type PandapeProcess } from "../client";
import { pandapeRoles, type PandapeRole } from "./groups";
import { readPandapeRoles, type PandapeRoleReading } from "./read";
import {
  importPandapeTemplates,
  pandapeTemplateLibrary,
  type PandapeTemplateImport,
  type PandapeTemplateOutcome,
} from "./service";
import { MAX_ROLES_PER_READ, MAX_TEMPLATES_PER_IMPORT } from "./shared";

const log = createLogger("pandape-import");

/** A screen is waiting: past this, say so and let it try again. */
const PATIENCE_MS = 15_000;
/** Pandapé status of a deleted process. */
const DELETED = 4;

type Failure = {
  ok: false;
  error: string;
  /** Pandapé asked to slow down: the same call works in a moment. */
  retry?: true;
};

const credentialsSchema = z.object({
  clientId: z.string().trim().min(1).max(200),
  clientSecret: z.string().trim().min(1).max(500),
});

async function guard(): Promise<{ ok: true; scope: TemplateScope } | Failure> {
  const t = await getTranslations("server.pandape");
  // The public demo makes no outbound calls with visitor-supplied keys.
  if (isDemoMode()) return { ok: false, error: t("disabledInDemo") };
  if (!(await can("templates:manage"))) return { ok: false, error: t("noTemplatePermission") };
  return { ok: true, scope: await requireTemplateScope("manage") };
}

async function failure(error: unknown): Promise<Failure> {
  const t = await getTranslations("server.pandape");
  if (error instanceof PandapeApiError) {
    return {
      ok: false,
      error: t(`errors.${error.code}`),
      ...(error.code === "rateLimited" ? { retry: true as const } : {}),
    };
  }
  log.error({ err: error }, "Pandapé models request failed");
  return { ok: false, error: t("errors.unavailable") };
}

async function invalid(): Promise<Failure> {
  return { ok: false, error: (await getTranslations("server.pandape"))("invalidRequest") };
}

function client(credentials: z.infer<typeof credentialsSchema>) {
  return createPandapeClient({ ...credentials, patienceMs: PATIENCE_MS });
}

/** The last time a process was published or created. Pandapé sends 0001-01-01 for "never". */
function usedAt(process: PandapeProcess): string | null {
  const dates = [process.publishedDate, process.insertDate].filter(
    (date): date is string => typeof date === "string" && date > "1900" && Number.isFinite(Date.parse(date)),
  );
  return dates.length > 0 ? new Date(Math.max(...dates.map((date) => Date.parse(date)))).toISOString() : null;
}

export type PandapeRoleView = PandapeRole & {
  /** The template this role was already imported into. */
  templateId: string | null;
  /** The library has a template with this name, from any origin. */
  inLibrary: boolean;
};

/**
 * Step 1: the roles behind the account's models and processes. The credentials
 * are used for this request only and never stored.
 */
export async function listPandapeRolesAction(
  input: z.input<typeof credentialsSchema>,
): Promise<{ ok: true; roles: PandapeRoleView[] } | Failure> {
  const access = await guard();
  if (!access.ok) return access;
  const parsed = credentialsSchema.safeParse(input);
  if (!parsed.success) return invalid();
  try {
    const pandape = client(parsed.data);
    // One after the other, so both use the token the first one asked for.
    const models = await pandape.listModels();
    const processes = await pandape.listProcesses();
    const library = await pandapeTemplateLibrary(access.scope.workspaceId);
    const roles = pandapeRoles([
      ...models.map((model) => ({
        id: model.idVacancyTemplate,
        name: model.name ?? "",
        source: "model" as const,
      })),
      ...processes
        .filter((process) => process.status !== DELETED && (process.job ?? "").trim())
        .map((process) => ({
          id: process.idVacancy,
          name: process.job ?? "",
          source: "process" as const,
          usedAt: usedAt(process),
        })),
    ]);
    return {
      ok: true,
      roles: roles.map((role) => ({
        ...role,
        templateId: role.ids.map((id) => library.byPandapeId.get(id)).find((id) => id !== undefined) ?? null,
        inLibrary: library.titleKeys.has(jobTitleKey(role.label)),
      })),
    };
  } catch (error) {
    return failure(error);
  }
}

const readSchema = credentialsSchema.extend({
  roles: z
    .array(
      z.object({
        key: z.string().min(1).max(100),
        source: z.enum(["model", "process"]),
        label: z.string().max(400),
        code: z.string().max(20).nullable(),
        ids: z.array(z.number().int().positive()).min(1).max(5_000),
      }),
    )
    .min(1)
    .max(MAX_ROLES_PER_READ),
});

/** Step 2: reads a few of the chosen roles. The browser asks again until it has them all. */
export async function readPandapeRolesAction(
  input: z.input<typeof readSchema>,
): Promise<{ ok: true; readings: PandapeRoleReading[] } | Failure> {
  const access = await guard();
  if (!access.ok) return access;
  const parsed = readSchema.safeParse(input);
  if (!parsed.success) return invalid();
  try {
    return { ok: true, readings: await readPandapeRoles(client(parsed.data), parsed.data.roles) };
  } catch (error) {
    return failure(error);
  }
}

const importSchema = z.object({
  department: z.string().trim().max(200).nullable(),
  drafts: z
    .array(
      z.object({
        key: z.string().min(1).max(100),
        ids: z.array(z.number().int().positive()).min(1).max(5_000),
        name: z.string().trim().min(1).max(MAX_TEMPLATE_NAME),
        title: z.string().trim().min(1).max(MAX_TEMPLATE_TITLE),
        roleCode: z.string().trim().max(MAX_ROLE_CODE).nullable(),
        employmentType: z.enum(EMPLOYMENT_TYPES),
        workplaceType: z.enum(WORKPLACE_TYPES),
        education: z.string().trim().max(200).nullable(),
        keywords: z.array(z.string().max(200)).max(50),
        introduction: z.string().max(100_000),
        sections: z
          .array(z.object({ title: z.string().max(MAX_SECTION_TITLE), body: z.string().max(100_000) }))
          .max(200),
        questions: z.array(z.unknown()).max(MAX_JOB_QUESTIONS),
        stages: z.unknown(),
      }),
    )
    .min(1)
    .max(MAX_TEMPLATES_PER_IMPORT),
});

/**
 * Step 3: creates templates from the drafts read before, with the stages the
 * importer confirmed. The drafts come back from the browser, so they pass the
 * same rules as a template typed in the editor.
 */
export async function importPandapeTemplatesAction(
  input: z.input<typeof importSchema>,
): Promise<{ ok: true; outcomes: PandapeTemplateOutcome[] } | Failure> {
  const access = await guard();
  if (!access.ok) return access;
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return invalid();
  if (!templateManageable(access.scope, parsed.data.department)) {
    return { ok: false, error: (await getTranslations("jobs.templates.errors"))("scopeDepartment") };
  }
  const outcomes: PandapeTemplateOutcome[] = [];
  const drafts: PandapeTemplateImport[] = [];
  for (const draft of parsed.data.drafts) {
    const stages = parseTemplateStages(draft.stages);
    const questions = parseJobApplicationQuestionsStrict(JSON.stringify(draft.questions));
    if (!stages.ok || questions.issues.length > 0) {
      outcomes.push({ key: draft.key, outcome: "failed", name: draft.name });
      continue;
    }
    drafts.push({ ...draft, questions: questions.questions, stages: stages.stages });
  }
  try {
    const created = await importPandapeTemplates({
      actor: access.scope,
      drafts,
      department: resolveCanonicalDepartment(parsed.data.department, await listWorkspaceDepartments()) ?? null,
    });
    revalidatePath("/dashboard/jobs/templates");
    return { ok: true, outcomes: [...outcomes, ...created] };
  } catch (error) {
    return failure(error);
  }
}
