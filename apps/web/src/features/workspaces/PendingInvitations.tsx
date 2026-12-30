"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MailIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmailText } from "@/components/ui/email-text";
import { StatusPill } from "@/components/ui/status-pill";
import {
  cancelWorkspaceInvitationAction,
  resendWorkspaceInvitationAction,
  resendWorkspaceInvitationsAction,
} from "@/features/workspaces/actions";
import { toast } from "@/lib/notification-island/toast";

import { BatchProgress, useBatchRun } from "./BatchProgress";
import type { WorkspaceInvitationItem } from "./data";
import { ShowMore, useShown } from "./ShowMore";

/** Invitations nobody has answered, each to be sent again or canceled, or all of them sent again. */
export function PendingInvitations({
  invitations,
  roleName,
  canInvite,
}: {
  invitations: WorkspaceInvitationItem[];
  roleName: (key: string) => string;
  canInvite: boolean;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const locale = useLocale();
  const { shown, hidden, showMore } = useShown(invitations);
  const failed = invitations.filter((item) => item.emailFailed);
  const date = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric" });
  if (invitations.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("pendingInvitations", { count: invitations.length })}
        </p>
        {canInvite && invitations.length > 1 ? (
          <div className="flex flex-wrap gap-2">
            {failed.length > 0 && failed.length < invitations.length ? (
              <ResendManyButton
                invitations={failed}
                label={t("resendFailedEmails", { count: failed.length })}
              />
            ) : null}
            <ResendManyButton invitations={invitations} label={t("resendAll")} />
          </div>
        ) : null}
      </div>
      <Card className="gap-0 overflow-hidden py-0">
        <ul className="divide-y">
          {shown.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3.5"
            >
              <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <MailIcon className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                    <span className="min-w-0 break-words">
                      <EmailText value={item.email} />
                    </span>
                    <StatusPill tone={item.emailFailed ? "warning" : "info"} className="shrink-0">
                      {item.emailFailed ? t("emailFailed") : t("invited")}
                    </StatusPill>
                  </p>
                  <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                    {item.personName ? `${item.personName} · ` : null}
                    {t("roleExpires", {
                      role: roleName(item.role),
                      date: date.format(item.expiresAt),
                    })}
                  </p>
                </div>
              </div>
              {canInvite ? (
                <div className="ml-auto flex items-center gap-2">
                  <ResendInvitationButton invitationId={item.id} />
                  <CancelInvitationButton invitationId={item.id} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
      <ShowMore hidden={hidden} onClick={showMore} />
    </div>
  );
}

/** Asks, then sends a list of invitations again, with how far it got. */
function ResendManyButton({
  invitations,
  label,
}: {
  invitations: WorkspaceInvitationItem[];
  label: string;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const batch = useBatchRun();

  async function resend() {
    const tally = { sent: 0, failed: 0, error: null as string | null };
    await batch.run(
      invitations.map((item) => item.id),
      async (part) => {
        const result = await resendWorkspaceInvitationsAction(part).catch(() => null);
        if (!result?.success) {
          tally.error = result?.error ?? t("resendFailed");
          return false;
        }
        tally.sent += result.sent ?? 0;
        tally.failed += result.failed ?? 0;
        return true;
      },
    );
    setOpen(false);
    const description =
      [tally.error, tally.failed ? t("resentFailed", { count: tally.failed }) : null]
        .filter((line) => line !== null)
        .join(" ") || undefined;
    const summary = t("resent", { count: tally.sent });
    if (tally.sent === 0) toast.error(t("resendFailed"), { description, duration: 10_000 });
    else if (description) toast.warning(summary, { description, duration: 10_000 });
    else toast.success(summary);
    router.refresh();
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog open={open} onOpenChange={(next) => (batch.progress ? undefined : setOpen(next))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("resendTitle", { count: invitations.length })}</DialogTitle>
            <DialogDescription>{t("resendDescription")}</DialogDescription>
          </DialogHeader>
          {batch.progress ? (
            <BatchProgress
              progress={batch.progress}
              stopping={batch.stopping}
              onStop={batch.stop}
            />
          ) : (
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t("cancel")}
              </Button>
              <Button type="button" onClick={() => void resend()}>
                {t("resend")}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ResendInvitationButton({ invitationId }: { invitationId: string }) {
  const t = useTranslations("features.workspaces.membersSection");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={isPending}
      onClick={() => {
        startTransition(async () => {
          const result = await resendWorkspaceInvitationAction(invitationId);
          if (result.success) {
            toast.success(t("invitationResent"));
            router.refresh();
          } else {
            toast.error(result.error ?? t("resendFailed"));
          }
        });
      }}
    >
      {isPending ? t("sending") : t("resend")}
    </Button>
  );
}

function CancelInvitationButton({ invitationId }: { invitationId: string }) {
  const t = useTranslations("features.workspaces.membersSection");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isPending}
      onClick={() => {
        startTransition(async () => {
          const result = await cancelWorkspaceInvitationAction(invitationId);
          if (result.success) {
            toast.success(t("invitationCanceled"));
            router.refresh();
          } else {
            toast.error(result.error ?? t("cancelInvitationFailed"));
          }
        });
      }}
    >
      {isPending ? t("canceling") : t("cancel")}
    </Button>
  );
}
