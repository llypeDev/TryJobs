import { getTranslations } from "next-intl/server";

import type { JobTemplate } from "@tryjobs/db";

import { getCareerPageData } from "@/features/career-page/data";
import { careerPreviewMessages } from "@/features/career-page/preview-messages";
import { getWorkspaceHiringCompliance } from "@/features/compliance/data";
import { getCustomFieldDefinitions } from "@/features/custom-fields/data";
import { getWorkspaceTimeZoneForJobs, listWorkspaceDepartments } from "@/features/jobs/data";
import { JobForm } from "@/features/jobs/JobForm";
import { getWorkspaceContext } from "@/features/workspaces/context";
import { isAiUsable } from "@/lib/ai/availability-shared";
import { getWorkspaceAiStatus } from "@/lib/ai/config";
import { getPublicBoardBase } from "@/lib/public-urls";

import { saveJobTemplateAction } from "./actions";
import { jobTemplateSeed } from "./content";
import { readTemplateStages } from "./stages";

/**
 * The template editor: the job editor itself, with the template's own fields in
 * place of what belongs to one opening. The page has checked `templates:manage`.
 */
export async function JobTemplateEditorPage({ template }: { template: JobTemplate | null }) {
  const t = await getTranslations("jobs.templates.form");
  const { organization: workspace } = await getWorkspaceContext();
  const [departments, careerPageData, aiStatus, workspaceTimeZone, hiringCompliance, customFieldDefinitions, boardBase] =
    await Promise.all([
      listWorkspaceDepartments(),
      getCareerPageData(workspace.slug),
      getWorkspaceAiStatus(workspace.id),
      getWorkspaceTimeZoneForJobs(workspace.id),
      getWorkspaceHiringCompliance(workspace.id),
      getCustomFieldDefinitions(workspace.id, "job"),
      getPublicBoardBase(workspace.slug),
    ]);

  return (
    <JobForm
      action={saveJobTemplateAction}
      seed={template ? jobTemplateSeed(template) : undefined}
      template={{
        id: template?.id ?? null,
        name: template?.name ?? "",
        roleCode: template?.roleCode ?? null,
        stages: readTemplateStages(template?.stages),
      }}
      submitLabel={t("save")}
      eyebrow={t("eyebrow")}
      workspaceTimeZone={workspaceTimeZone}
      departments={departments}
      aiConfigured={isAiUsable(aiStatus)}
      previewWorkspace={careerPageData?.workspace ?? null}
      previewConfig={careerPageData?.config ?? null}
      previewBoardBase={boardBase}
      hiringCompliance={hiringCompliance}
      previewMessages={careerPageData ? careerPreviewMessages(careerPageData.config.language) : undefined}
      customFieldDefinitions={customFieldDefinitions}
    />
  );
}
