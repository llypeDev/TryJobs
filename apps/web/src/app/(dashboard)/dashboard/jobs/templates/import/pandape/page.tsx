import { getTranslations } from "next-intl/server";

import { listWorkspaceDepartments } from "@/features/jobs/data";
import { PandapeTemplatesImport } from "@/features/pandape/templates/PandapeTemplatesImport";
import { requirePagePermission } from "@/features/workspaces/permissions-server";

export const dynamic = "force-dynamic";

/** Pandapé migration: vacancy models and the roles of past processes become job templates. */
export default async function PandapeTemplatesImportPage() {
  await requirePagePermission("templates:manage");
  const [t, departments] = await Promise.all([
    getTranslations("features.pandape.templates"),
    listWorkspaceDepartments(),
  ]);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-page text-near-ink">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-soft-ink">{t("subtitle")}</p>
      </div>
      <PandapeTemplatesImport departments={departments} />
    </div>
  );
}
