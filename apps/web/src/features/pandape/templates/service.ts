import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db, externalReferences, jobTemplates } from "@tryjobs/db";

import { sanitizeRichHtml } from "@/features/career-page/rich-html";
import { jobTemplateContent, jobTemplateSeed } from "@/features/job-templates/content";
import {
  insertJobTemplate,
  isTemplateNameTaken,
  JOB_TEMPLATE_ENTITY,
  type JobTemplateActor,
} from "@/features/job-templates/service";
import { MAX_TEMPLATE_NAME, type JobTemplateStage } from "@/features/job-templates/shared";
import { jobTitleKey } from "@/features/job-templates/title";
import { jobToFormValues } from "@/features/jobs/form-values";
import { logAuditEvent } from "@/lib/audit-log";
import { createLogger } from "@/lib/logger";

import { PANDAPE_SOURCE } from "../service";
import type { PandapeTemplateDraft } from "./draft";
import { freeTemplateName } from "./groups";

const log = createLogger("pandape-import");

/** A draft with its stages confirmed; null follows the default pipeline. */
export type PandapeTemplateImport = Omit<PandapeTemplateDraft, "folders" | "leftOutQuestions"> & {
  stages: JobTemplateStage[] | null;
};

export type PandapeTemplateOutcome =
  | { key: string; outcome: "created" | "skipped"; templateId: string; name: string }
  | { key: string; outcome: "failed"; name: string };

/** The library as the import needs it: which Pandapé ids are in, and which roles it already has. */
export async function pandapeTemplateLibrary(
  workspaceId: string,
): Promise<{ byPandapeId: Map<number, string>; titleKeys: Set<string> }> {
  const [references, templates] = await Promise.all([
    db
      .select({ externalId: externalReferences.externalId, templateId: externalReferences.entityId })
      .from(externalReferences)
      .where(
        and(
          eq(externalReferences.workspaceId, workspaceId),
          eq(externalReferences.source, PANDAPE_SOURCE),
          eq(externalReferences.entity, JOB_TEMPLATE_ENTITY),
        ),
      ),
    db.select({ name: jobTemplates.name }).from(jobTemplates).where(eq(jobTemplates.workspaceId, workspaceId)),
  ]);
  return {
    byPandapeId: new Map(references.map((row) => [Number(row.externalId), row.templateId])),
    titleKeys: new Set(templates.map((template) => jobTitleKey(template.name))),
  };
}

function safeHtml(html: string): string {
  return html ? sanitizeRichHtml(html, { allowEmbeds: false, placeholder: "" }) : "";
}

/** The draft as a template stores it, read back through the same rules as any stored template. */
function draftContent(draft: PandapeTemplateImport) {
  const seed = jobTemplateSeed({
    title: draft.title,
    department: null,
    content: {
      employmentType: draft.employmentType,
      workplaceType: draft.workplaceType,
      education: draft.education,
      keywords: draft.keywords,
      description: safeHtml(draft.introduction),
      contentSections: draft.sections.map((section, index) => ({
        id: `section-${index + 1}`,
        title: section.title,
        body: safeHtml(section.body),
      })),
      applicationConfig: { questions: draft.questions },
    },
  });
  return jobTemplateContent(jobToFormValues(seed));
}

class AlreadyImported extends Error {
  constructor(
    readonly templateId: string,
    readonly templateName: string,
  ) {
    super("alreadyImported");
  }
}

/** Creates one template, or throws `AlreadyImported` when any of its Pandapé ids already has one. */
async function createTemplate(
  actor: JobTemplateActor,
  draft: PandapeTemplateImport,
  name: string,
  department: string | null,
): Promise<string> {
  return db.transaction(async (tx) => {
    const templateId = await insertJobTemplate(tx, actor, {
      name,
      title: draft.title,
      roleCode: draft.roleCode,
      department,
      content: draftContent(draft),
      stages: draft.stages,
    });
    const externalIds = [...new Set(draft.ids)].map(String);
    const added = await tx
      .insert(externalReferences)
      .values(
        externalIds.map((externalId) => ({
          workspaceId: actor.workspaceId,
          source: PANDAPE_SOURCE,
          entity: JOB_TEMPLATE_ENTITY,
          externalId,
          entityId: templateId,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: externalReferences.id });
    if (added.length < externalIds.length) {
      // Leaving the transaction undoes the template inserted above.
      const [existing] = await tx
        .select({ id: jobTemplates.id, name: jobTemplates.name })
        .from(externalReferences)
        .innerJoin(jobTemplates, eq(jobTemplates.id, externalReferences.entityId))
        .where(
          and(
            eq(externalReferences.workspaceId, actor.workspaceId),
            eq(externalReferences.source, PANDAPE_SOURCE),
            eq(externalReferences.entity, JOB_TEMPLATE_ENTITY),
            inArray(externalReferences.externalId, externalIds),
          ),
        )
        .orderBy(jobTemplates.createdAt)
        .limit(1);
      throw existing ? new AlreadyImported(existing.id, existing.name) : new Error("template reference conflict");
    }
    return templateId;
  });
}

/**
 * Creates one template per draft. Running the import again never duplicates:
 * every Pandapé id of the role is recorded in the template's own transaction,
 * and one of them is enough to recognise it. A name already in use gets the
 * role code, or a number.
 */
export async function importPandapeTemplates(input: {
  actor: JobTemplateActor;
  drafts: readonly PandapeTemplateImport[];
  department: string | null;
}): Promise<PandapeTemplateOutcome[]> {
  const { actor, department } = input;
  const names = await db
    .select({ name: jobTemplates.name })
    .from(jobTemplates)
    .where(eq(jobTemplates.workspaceId, actor.workspaceId));
  const taken = new Set(names.map((row) => row.name.toLowerCase()));
  const outcomes: PandapeTemplateOutcome[] = [];

  for (const draft of input.drafts) {
    let outcome: PandapeTemplateOutcome | null = null;
    while (!outcome) {
      const name = freeTemplateName({ name: draft.name, code: draft.roleCode }, taken, MAX_TEMPLATE_NAME);
      try {
        const templateId = await createTemplate(actor, draft, name, department);
        taken.add(name.toLowerCase());
        outcome = { key: draft.key, outcome: "created", templateId, name };
        await logAuditEvent({
          workspaceId: actor.workspaceId,
          actorId: actor.userId,
          actorEmail: actor.userEmail,
          action: "job_template.imported",
          resourceType: "job_template",
          resourceId: templateId,
          severity: "info",
          metadata: { name, source: PANDAPE_SOURCE, externalId: String(draft.ids[0]) },
        });
      } catch (error) {
        if (error instanceof AlreadyImported) {
          outcome = { key: draft.key, outcome: "skipped", templateId: error.templateId, name: error.templateName };
        } else if (!taken.has(name.toLowerCase()) && isTemplateNameTaken(error)) {
          // Someone just used the name; the next round picks another one.
          taken.add(name.toLowerCase());
        } else {
          log.error({ err: error, externalId: draft.ids[0] }, "Pandapé model import failed");
          outcome = { key: draft.key, outcome: "failed", name: draft.name };
        }
      }
    }
    outcomes.push(outcome);
  }
  return outcomes;
}
