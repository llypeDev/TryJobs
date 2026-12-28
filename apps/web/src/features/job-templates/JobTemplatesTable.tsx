"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Copy, LayoutTemplate, MoreHorizontal, Pencil, Search, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FILTER_ALL, FilterPill } from "@/components/ui/FilterPill";
import { HumanTable, HumanTableHead, Td, Th, Tr } from "@/components/ui/human-table";
import { Input } from "@/components/ui/input";
import { canonicalDepartments, departmentKey } from "@/features/jobs/department";
import { ShortDate } from "@/lib/date-hydration";
import { useEnumLabels } from "@/lib/enum-labels";
import { toast } from "@/lib/notification-island/toast";

import { deleteJobTemplateAction, duplicateJobTemplateAction } from "./actions";
import type { JobTemplateListItem } from "./data";
import { foldTitle } from "./title";

export function JobTemplatesTable({
  templates,
  canCreateJob,
  canManage,
}: {
  templates: JobTemplateListItem[];
  canCreateJob: boolean;
  canManage: boolean;
}) {
  const t = useTranslations("jobs.templates.list");
  const labels = useEnumLabels();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState(FILTER_ALL);
  const [deleting, setDeleting] = useState<JobTemplateListItem | null>(null);
  const [busy, startTransition] = useTransition();

  const departments = useMemo(
    () => canonicalDepartments(templates.map((template) => template.department)),
    [templates],
  );
  const filtered = useMemo(() => {
    const words = foldTitle(query).split(" ").filter(Boolean);
    return templates.filter((template) => {
      if (department !== FILTER_ALL && departmentKey(template.department) !== departmentKey(department)) {
        return false;
      }
      const text = foldTitle(
        [template.name, template.title, template.roleCode, template.department].filter(Boolean).join(" "),
      );
      return words.every((word) => text.includes(word));
    });
  }, [templates, query, department]);
  const filtersActive = query.trim() !== "" || department !== FILTER_ALL;

  function clearFilters() {
    setQuery("");
    setDepartment(FILTER_ALL);
  }

  function duplicate(template: JobTemplateListItem) {
    startTransition(async () => {
      const result = await duplicateJobTemplateAction(template.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(t("duplicated"));
      router.push(`/dashboard/jobs/templates/${result.templateId}` as Route);
    });
  }

  async function remove() {
    if (!deleting) return;
    const result = await deleteJobTemplateAction(deleting.id);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(t("deleted"));
    router.refresh();
  }

  /** Whoever manages the template opens it; everyone else starts a job from it. */
  const hrefOf = (template: JobTemplateListItem): Route | null => {
    if (canManage && template.manageable) return `/dashboard/jobs/templates/${template.id}` as Route;
    return canCreateJob ? (`/dashboard/jobs/new?template=${template.id}` as Route) : null;
  };

  return (
    <Card className="gap-0 py-0">
      <div className="flex flex-wrap items-center gap-2 px-4 py-4 sm:px-5">
        <div className="relative w-full sm:w-72">
          <Search aria-hidden className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-soft-ink" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
            className="h-9 rounded-full border-transparent bg-card-inset pl-9 shadow-none md:text-small"
          />
        </div>
        {departments.length > 0 ? (
          <FilterPill label={t("department")} value={department} onChange={setDepartment} options={departments} />
        ) : null}
        {filtersActive ? (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="rounded-full text-soft-ink">
            {t("clear")}
          </Button>
        ) : null}
      </div>

      <p className="border-t border-hairline px-4 py-3 text-[13px] text-soft-ink sm:px-5" aria-live="polite">
        {t("count", { count: filtered.length })}
      </p>

      {filtered.length > 0 ? (
        <HumanTable className="px-2 pb-3">
          <HumanTableHead>
            <Th>{t("template")}</Th>
            <Th className="hidden sm:table-cell">{t("type")}</Th>
            <Th className="hidden md:table-cell">{t("contents")}</Th>
            <Th className="hidden lg:table-cell">{t("updated")}</Th>
            <Th srOnly>{t("actions")}</Th>
          </HumanTableHead>
          <tbody>
            {filtered.map((template) => {
              const href = hrefOf(template);
              const identity = (
                <>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-inner)] bg-card-inset text-soft-ink">
                    <LayoutTemplate aria-hidden className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14.5px] leading-snug font-medium break-words text-near-ink group-hover:underline group-hover:underline-offset-4">
                      {template.name}
                    </span>
                    <span className="mt-0.5 block text-xs break-words text-soft-ink">
                      {[
                        template.roleCode ? t("code", { code: template.roleCode }) : null,
                        template.department,
                        template.title === template.name ? null : template.title,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </>
              );
              return (
                <Tr key={template.id} onActivate={href ? () => router.push(href) : undefined}>
                  <Td className="min-w-56">
                    {href ? (
                      <Link
                        href={href}
                        className="group flex items-center gap-3 rounded-[var(--radius-btn)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
                      >
                        {identity}
                      </Link>
                    ) : (
                      <span className="flex items-center gap-3">{identity}</span>
                    )}
                  </Td>
                  <Td className="hidden whitespace-nowrap text-[13px] text-soft-ink sm:table-cell">
                    {[labels.employmentType(template.employmentType), labels.distinctWorkplace(template)]
                      .filter(Boolean)
                      .join(" · ")}
                  </Td>
                  <Td className="hidden whitespace-nowrap text-[13px] text-soft-ink md:table-cell">
                    {[
                      t("questions", { count: template.questions }),
                      template.stages === null ? t("defaultStages") : t("ownStages", { count: template.stages }),
                    ].join(" · ")}
                  </Td>
                  <Td className="hidden whitespace-nowrap text-[13px] text-soft-ink lg:table-cell">
                    <ShortDate value={template.updatedAt} />
                  </Td>
                  <Td className="w-px text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      {canCreateJob ? (
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/dashboard/jobs/new?template=${template.id}` as Route}>{t("use")}</Link>
                        </Button>
                      ) : null}
                      {canManage && template.manageable ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 rounded-full text-soft-ink data-[state=open]:bg-row-wash"
                              aria-label={t("actionsOf", { name: template.name })}
                              disabled={busy}
                            >
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem asChild>
                              <Link href={`/dashboard/jobs/templates/${template.id}` as Route}>
                                <Pencil />
                                {t("edit")}
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => duplicate(template)}>
                              <Copy />
                              {t("duplicate")}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(template)}>
                              <Trash2 />
                              {t("delete")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </span>
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </HumanTable>
      ) : (
        <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
          <Search aria-hidden className="size-5 text-quiet-mist" />
          <p className="text-sm text-soft-ink">{t("noMatches")}</p>
          <Button variant="outline" size="sm" onClick={clearFilters}>
            {t("clearFilters")}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? null : setDeleting(null))}
        tone="destructive"
        title={t("deleteTitle", { name: deleting?.name ?? "" })}
        description={t("deleteDescription")}
        confirmLabel={t("deleteConfirm")}
        cancelLabel={t("cancel")}
        onConfirm={remove}
      />
    </Card>
  );
}
