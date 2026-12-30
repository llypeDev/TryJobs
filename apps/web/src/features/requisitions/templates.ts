import "server-only";

import { sanitizeRichHtml } from "@/features/career-page/rich-html";
import { jobTemplateSeed } from "@/features/job-templates/content";
import { readTemplate, readTemplateOptions, templateReach } from "@/features/job-templates/data";
import type { JobTemplateOption } from "@/features/job-templates/shared";
import { parseJobContentSections } from "@/features/jobs/config";

import { requisitionTemplateFields, type RequisitionTemplate } from "./form-values";
import type { RequisitionActor } from "./service";

/**
 * Job templates for whoever asks for headcount: `requisitions:request` is
 * enough to start a requisition from one, without being able to open jobs. The
 * departments of the role limit which ones, as in the library.
 */

/** Null when the actor does not ask for headcount, and so has no template to choose. */
function reachOf(actor: RequisitionActor) {
  return actor.permissions.includes("requisitions:request")
    ? templateReach(actor.workspaceId, actor.scope)
    : null;
}

export async function listRequisitionTemplates(actor: RequisitionActor): Promise<JobTemplateOption[]> {
  const reach = reachOf(actor);
  return reach ? readTemplateOptions(reach) : [];
}

/** The description and the sections after it, without embeds and without the empty ones. */
function templatePreview(seed: ReturnType<typeof jobTemplateSeed>): RequisitionTemplate["preview"] {
  return [
    { title: null, body: seed.description },
    ...parseJobContentSections(seed.contentSections),
  ]
    .map(({ title, body }) => ({
      title,
      html: sanitizeRichHtml(body, { allowEmbeds: false, placeholder: "" }),
    }))
    .filter(({ html }) => html.replace(/<[^>]*>/g, "").trim() !== "");
}

/** Null when it was deleted or is out of the actor's reach. */
export async function getRequisitionTemplate(
  actor: RequisitionActor,
  templateId: string | null | undefined,
): Promise<RequisitionTemplate | null> {
  const reach = reachOf(actor);
  const template = reach && (await readTemplate(reach, templateId));
  if (!template) return null;
  const seed = jobTemplateSeed(template);
  return {
    id: template.id,
    name: template.name,
    fields: requisitionTemplateFields(seed),
    preview: templatePreview(seed),
  };
}
