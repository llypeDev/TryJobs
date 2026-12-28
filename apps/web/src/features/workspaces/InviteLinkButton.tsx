"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "@/lib/notification-island/toast";
import { copyText } from "@/lib/utils";

import {
  disableInviteLinkAction,
  enableInviteLinkAction,
  rotateInviteLinkAction,
} from "@/features/workspaces/actions";
import type {
  AssignableRole,
  InviteLinkState,
} from "@/features/workspaces/InviteTeammatesSheet";
import { roleLabel } from "@/features/workspaces/permissions";
import {
  CheckIcon,
  CopyIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

/** Share-link icon (streamline:share-link via better-icons). */
function ShareLinkIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 14 14"
      className={className ?? "size-4"}
      aria-hidden="true"
    >
      <path
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.75 9.25a2.25 2.25 0 1 0 0-4.5a2.25 2.25 0 0 0 0 4.5m8.5 4.25a2.25 2.25 0 1 0 0-4.5a2.25 2.25 0 0 0 0 4.5m0-8.5a2.25 2.25 0 1 0 0-4.5a2.25 2.25 0 0 0 0 4.5M4.76 6l4.48-2.25M4.76 8l4.48 2.25"
      />
    </svg>
  );
}

/**
 * Invite-link control rendered as an icon button beside "Invite". Opens a
 * popover to toggle, copy, and rotate the workspace's shareable join link.
 */
export function InviteLinkButton({
  inviteLink,
  assignableRoles,
}: {
  inviteLink: InviteLinkState;
  assignableRoles: AssignableRole[];
}) {
  const t = useTranslations("features.workspaces.inviteLinkButton");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  // Sacred rule: a shareable link never grants Owner. Promotion is a
  // deliberate act from the members list.
  const invitableRoles = assignableRoles.filter((r) => r.key !== "owner");
  // The role chosen the last time the link was on. A link that never existed
  // has a stored default nobody chose, so it starts empty.
  const [role, setRole] = useState(
    inviteLink.token && invitableRoles.some((r) => r.key === inviteLink.role)
      ? inviteLink.role
      : "",
  );
  const [roleMissing, setRoleMissing] = useState(false);

  const url =
    inviteLink.token && typeof window !== "undefined"
      ? `${window.location.origin}/join/${inviteLink.token}`
      : null;

  function enable() {
    if (!role) {
      setRoleMissing(true);
      return;
    }
    start(async () => {
      const fd = new FormData();
      fd.set("role", role);
      const result = await enableInviteLinkAction({ success: false }, fd);
      if (result.success) {
        toast.success(t("linkEnabled"));
        router.refresh();
      } else {
        toast.error(result.error ?? t("unableToEnable"));
      }
    });
  }

  function disable() {
    start(async () => {
      const result = await disableInviteLinkAction();
      if (result.success) {
        toast.success(t("linkDisabled"));
        router.refresh();
      } else {
        toast.error(result.error ?? t("unableToDisable"));
      }
    });
  }

  function rotate() {
    start(async () => {
      const result = await rotateInviteLinkAction();
      if (result.success) {
        toast.success(t("linkRotated"));
        router.refresh();
      } else {
        toast.error(result.error ?? t("unableToRotate"));
      }
    });
  }

  function copy() {
    if (!url) return;
    void copyText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">
          <ShareLinkIcon className="size-4" />
          {t("title")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">{t("title")}</p>
            <p className="text-xs text-muted-foreground">
              {t("description")}
            </p>
          </div>
          <Switch
            aria-label={t("title")}
            checked={inviteLink.enabled}
            disabled={pending}
            onCheckedChange={(checked) => (checked ? enable() : disable())}
          />
        </div>

        {inviteLink.enabled && url ? (
          <>
            <div className="flex items-center gap-2">
              <Input
                readOnly
                value={url}
                className="flex-1 bg-muted/30 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={copy}
                aria-label={t("copyLink")}
              >
                {copied ? (
                  <CheckIcon className="size-4 text-near-ink" />
                ) : (
                  <CopyIcon className="size-4" />
                )}
              </Button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">
                {t.rich("joinsAs", {
                  role:
                    assignableRoles.find((r) => r.key === inviteLink.role)?.name ??
                    roleLabel(inviteLink.role),
                  strong: (chunks) => (
                    <span className="font-medium text-foreground">{chunks}</span>
                  ),
                })}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={rotate}
                disabled={pending}
                className="shrink-0 text-xs text-muted-foreground"
              >
                {t("rotate")}
              </Button>
            </div>
          </>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="invite-link-role" className="text-xs text-muted-foreground">
              {t("roleLabel")}
            </Label>
            <Select
              value={role}
              onValueChange={(value) => {
                setRole(value);
                setRoleMissing(false);
              }}
            >
              <SelectTrigger
                id="invite-link-role"
                className="h-9 w-full"
                aria-invalid={roleMissing || undefined}
              >
                <SelectValue placeholder={t("chooseRole")} />
              </SelectTrigger>
              <SelectContent>
                {invitableRoles.map((r) => (
                  <SelectItem key={r.key} value={r.key}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {roleMissing ? (
              <p role="alert" className="text-[11px] text-destructive">
                {t("roleMissing")}
              </p>
            ) : (
              <p className="text-[11px] text-muted-foreground">{t("enableToggleHint")}</p>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
