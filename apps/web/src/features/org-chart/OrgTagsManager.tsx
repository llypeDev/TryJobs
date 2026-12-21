"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArchiveIcon, ArchiveRestoreIcon, PencilIcon, PlusIcon, Tags, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusPill } from "@/components/ui/status-pill";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "@/lib/notification-island/toast";

import {
  createOrgTagAction,
  deleteOrgTagAction,
  setOrgTagArchivedAction,
  updateOrgTagAction,
} from "./tags-actions";
import {
  ORG_TAG_TONES,
  type OrgTagActionResult,
  type OrgTagCatalogRow,
  type OrgTagTone,
} from "./tags-shared";

type Draft = { id: string | null; name: string; description: string; tone: OrgTagTone };

const emptyDraft: Draft = { id: null, name: "", description: "", tone: "neutral" };

/**
 * The workspace's catalog of people tags: what can be given to a person on the
 * org chart. Archiving retires a tag without taking it from the people who
 * carry it; deleting takes it from everyone.
 */
export function OrgTagsManager({ tags }: { tags: OrgTagCatalogRow[] }) {
  const t = useTranslations("pages.dashboardOrgChart.tagCatalog");
  const router = useRouter();
  const fieldId = useId();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<OrgTagCatalogRow | null>(null);

  const run = (
    action: () => Promise<OrgTagActionResult>,
    success: string,
    after?: () => void,
  ) => {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(t(`errors.${result.code}`));
          return;
        }
        toast.success(success);
        after?.();
        router.refresh();
      } catch {
        toast.error(t("errors.unknown"));
      }
    });
  };

  const submit = () => {
    if (!draft || !draft.name.trim()) return;
    const input = {
      name: draft.name,
      description: draft.description,
      tone: draft.tone,
    };
    run(
      () => (draft.id ? updateOrgTagAction(draft.id, input) : createOrgTagAction(input)),
      draft.id ? t("updated") : t("created"),
      () => setDraft(null),
    );
  };

  const newButton = (
    <Button size="sm" onClick={() => setDraft(emptyDraft)} disabled={pending}>
      <PlusIcon />
      {t("new")}
    </Button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-[15px] font-semibold text-near-ink">{t("title")}</h2>
          <p className="text-small text-soft-ink">{t("description")}</p>
        </div>
        {tags.length > 0 ? newButton : null}
      </div>

      {tags.length === 0 ? (
        <EmptyState
          icon={Tags}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          action={newButton}
        />
      ) : (
        <Card className="gap-0 p-0">
          <ul className="divide-y divide-hairline">
            {tags.map((tag) => (
              <li
                key={tag.id}
                className="group flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 hover:bg-card-inset/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={tag.tone} size="sm">
                      {tag.name}
                    </StatusPill>
                    {tag.archived ? (
                      <StatusPill tone="neutral" size="sm" dot={false}>
                        {t("archived")}
                      </StatusPill>
                    ) : null}
                  </div>
                  {tag.description ? (
                    <p className="mt-1 text-small text-soft-ink">{tag.description}</p>
                  ) : null}
                </div>
                <span className="shrink-0 text-small tabular-nums text-soft-ink">
                  {t("people", { count: tag.peopleCount })}
                </span>
                <div className="flex shrink-0 items-center gap-0.5">
                  <RowAction
                    label={t("editSr", { name: tag.name })}
                    tooltip={t("edit")}
                    disabled={pending}
                    onClick={() =>
                      setDraft({
                        id: tag.id,
                        name: tag.name,
                        description: tag.description ?? "",
                        tone: tag.tone,
                      })
                    }
                  >
                    <PencilIcon />
                  </RowAction>
                  <RowAction
                    label={
                      tag.archived
                        ? t("restoreSr", { name: tag.name })
                        : t("archiveSr", { name: tag.name })
                    }
                    tooltip={tag.archived ? t("restore") : t("archive")}
                    disabled={pending}
                    onClick={() =>
                      run(
                        () => setOrgTagArchivedAction(tag.id, !tag.archived),
                        tag.archived ? t("restored") : t("archivedDone"),
                      )
                    }
                  >
                    {tag.archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
                  </RowAction>
                  <RowAction
                    label={t("deleteSr", { name: tag.name })}
                    tooltip={t("delete")}
                    disabled={pending}
                    onClick={() => setDeleting(tag)}
                  >
                    <Trash2Icon />
                  </RowAction>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Dialog open={draft !== null} onOpenChange={(next) => !pending && !next && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? t("editTitle") : t("newTitle")}</DialogTitle>
            <DialogDescription>{t("formDescription")}</DialogDescription>
          </DialogHeader>
          {draft ? (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-name`}>{t("name")}</Label>
                <Input
                  id={`${fieldId}-name`}
                  value={draft.name}
                  maxLength={40}
                  autoFocus
                  required
                  placeholder={t("namePlaceholder")}
                  disabled={pending}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-description`}>{t("meaning")}</Label>
                <Textarea
                  id={`${fieldId}-description`}
                  value={draft.description}
                  maxLength={200}
                  rows={2}
                  placeholder={t("meaningPlaceholder")}
                  disabled={pending}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                />
                <p className="text-caption text-soft-ink">{t("meaningHelp")}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-tone`}>{t("tone")}</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <Select
                    value={draft.tone}
                    onValueChange={(value) => setDraft({ ...draft, tone: value as OrgTagTone })}
                    disabled={pending}
                  >
                    <SelectTrigger id={`${fieldId}-tone`} className="w-48">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ORG_TAG_TONES.map((tone) => (
                        <SelectItem key={tone} value={tone}>
                          {t(`tones.${tone}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <StatusPill tone={draft.tone} size="sm">
                    {draft.name.trim() || t("namePlaceholder")}
                  </StatusPill>
                </div>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setDraft(null)}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit" disabled={pending || !draft.name.trim()}>
                  {draft.id ? t("save") : t("create")}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
        tone="destructive"
        title={t("deleteTitle", { name: deleting?.name ?? "" })}
        description={t("deleteDescription", { count: deleting?.peopleCount ?? 0 })}
        confirmLabel={t("deleteConfirm")}
        cancelLabel={t("cancel")}
        busy={pending}
        onConfirm={() => {
          const tag = deleting;
          if (!tag) return;
          run(() => deleteOrgTagAction(tag.id), t("deleted"));
        }}
      />
    </div>
  );
}

/** Icon-only row action with an accessible name and a tooltip. */
function RowAction({
  label,
  tooltip,
  disabled,
  onClick,
  children,
}: {
  label: string;
  tooltip: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
