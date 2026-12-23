"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Tags } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/lib/notification-island/toast";

import { OrgTagPills } from "./OrgTagPills";
import { setOrgPersonTagsAction } from "./tags-actions";
import { ORG_PERSON_TAG_LIMIT, type OrgTagOption } from "./tags-shared";

/**
 * The tags of the person in focus, and the dialog that sets them. Rendered only
 * for a viewer who may tag this person, so nobody meets their own tags here.
 */
export function OrgPersonTagsControl({
  personId,
  personName,
  tags,
  options,
}: {
  personId: string;
  personName: string;
  /** The tags the person carries now. */
  tags: OrgTagOption[];
  /** The tags that can be given. */
  options: OrgTagOption[];
}) {
  const t = useTranslations("pages.dashboardOrgChart.tags");
  const router = useRouter();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  // An archived tag the person still carries stays in the list, so it can be removed.
  const choices = [
    ...options,
    ...tags.filter((tag) => !options.some((option) => option.id === tag.id)),
  ];
  const atLimit = selected.length >= ORG_PERSON_TAG_LIMIT;

  const openDialog = () => {
    setSelected(tags.map((tag) => tag.id));
    setOpen(true);
  };

  const toggle = (tagId: string, checked: boolean) => {
    setSelected((current) =>
      checked ? [...new Set([...current, tagId])] : current.filter((id) => id !== tagId),
    );
  };

  const save = () => {
    startTransition(async () => {
      const result = await setOrgPersonTagsAction({ personId, tagIds: selected });
      if (!result.ok) {
        toast.error(t(`errors.${result.code}`));
        return;
      }
      toast.success(t("saved"));
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <div className="rounded-[var(--radius-inner)] border border-mist-border bg-card px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 className="flex items-center gap-1.5 text-small font-medium text-near-ink">
          <Tags aria-hidden className="size-3.5 text-soft-ink" />
          {t("title")}
        </h3>
        <Button type="button" size="sm" variant="outline" onClick={openDialog}>
          {tags.length > 0 ? t("edit") : t("add")}
        </Button>
      </div>
      {tags.length > 0 ? (
        <OrgTagPills tags={tags} className="mt-2" />
      ) : (
        <p className="mt-1 text-small text-soft-ink">
          {choices.length > 0 ? t("none") : t("noCatalog")}
        </p>
      )}
      <p className="mt-2 text-caption text-soft-ink">{t("privacy", { name: personName })}</p>

      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dialogTitle", { name: personName })}</DialogTitle>
            <DialogDescription>{t("dialogDescription", { name: personName })}</DialogDescription>
          </DialogHeader>
          {choices.length > 0 ? (
            <ul className="max-h-80 space-y-1 overflow-y-auto">
              {choices.map((tag) => {
                const checked = selected.includes(tag.id);
                const inputId = `${fieldId}-${tag.id}`;
                return (
                  <li key={tag.id}>
                    <label
                      htmlFor={inputId}
                      className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-inner)] px-2 py-2 hover:bg-row-wash"
                    >
                      <Checkbox
                        id={inputId}
                        checked={checked}
                        disabled={pending || (!checked && (atLimit || tag.archived))}
                        onCheckedChange={(value) => toggle(tag.id, value === true)}
                        className="mt-0.5"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <StatusPill tone={tag.tone} size="sm">
                            {tag.name}
                          </StatusPill>
                          {tag.archived ? (
                            <span className="text-caption text-soft-ink">{t("archived")}</span>
                          ) : null}
                        </span>
                        {tag.description ? (
                          <span className="mt-1 block text-small text-soft-ink">
                            {tag.description}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-small text-soft-ink">{t("noCatalog")}</p>
          )}
          {atLimit ? (
            <p className="text-caption text-soft-ink" role="status">
              {t("limit", { count: ORG_PERSON_TAG_LIMIT })}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={pending || choices.length === 0} onClick={save}>
              {pending ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
