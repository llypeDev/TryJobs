"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/notification-island/toast";

import { linkOrgPersonMemberAction } from "./actions";
import type { OrgLinkableMember, OrgLinkedMember } from "./data";

const NONE = "none";

/**
 * Pick the workspace member a person on the chart signs in as. Saved on change:
 * it is one value, and the page shows the result straight away.
 */
export function OrgPersonMemberLink({
  personId,
  current,
  members,
}: {
  personId: string;
  current: OrgLinkedMember | null;
  members: OrgLinkableMember[];
}) {
  const t = useTranslations("pages.dashboardOrgChart.link");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const change = (value: string) => {
    const memberId = value === NONE ? null : value;
    if (memberId === (current?.id ?? null)) return;
    startTransition(async () => {
      const result = await linkOrgPersonMemberAction({ personId, memberId });
      if (result.ok) {
        toast.success(memberId ? t("linked") : t("unlinked"));
        router.refresh();
        return;
      }
      toast.error(result.message ?? t(`errors.${result.code}`));
    });
  };

  return (
    <div className="mt-3 space-y-1.5">
      <Label htmlFor="org-person-member">{t("label")}</Label>
      <Select value={current?.id ?? NONE} onValueChange={change} disabled={pending}>
        <SelectTrigger id="org-person-member" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t("none")}</SelectItem>
          {members.map((member) => (
            <SelectItem
              key={member.id}
              value={member.id}
              disabled={member.linked && member.id !== current?.id}
            >
              {member.name} · {member.email}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-caption text-soft-ink">{t("help")}</p>
    </div>
  );
}
