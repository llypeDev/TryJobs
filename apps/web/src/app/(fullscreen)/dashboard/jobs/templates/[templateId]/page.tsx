import { notFound } from "next/navigation";

import { getJobTemplate } from "@/features/job-templates/data";
import { JobTemplateEditorPage } from "@/features/job-templates/JobTemplateEditorPage";
import { requirePagePermission } from "@/features/workspaces/permissions-server";

export const dynamic = "force-dynamic";

type JobTemplatePageProps = { params: Promise<{ templateId: string }> };

export default async function JobTemplatePage({ params }: JobTemplatePageProps) {
  await requirePagePermission("templates:manage");
  const template = await getJobTemplate((await params).templateId);
  // Out of the caller's departments and unknown answer alike.
  if (!template?.manageable) notFound();
  return <JobTemplateEditorPage template={template} />;
}
