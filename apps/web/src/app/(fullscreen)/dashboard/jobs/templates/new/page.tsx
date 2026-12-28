import { JobTemplateEditorPage } from "@/features/job-templates/JobTemplateEditorPage";
import { requirePagePermission } from "@/features/workspaces/permissions-server";

export const dynamic = "force-dynamic";

export default async function NewJobTemplatePage() {
  await requirePagePermission("templates:manage");
  return <JobTemplateEditorPage template={null} />;
}
