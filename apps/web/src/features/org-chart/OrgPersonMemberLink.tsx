"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, ChevronsUpDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { foldName } from "@/features/candidates/duplicate-signals";
import { toast } from "@/lib/notification-island/toast";
import { cn } from "@/lib/utils";

import { linkOrgPersonMemberAction } from "./actions";
import type { OrgLinkedMember } from "./data";

const NONE = "none";

/**
 * Pick the workspace member a person on the chart signs in as, among the
 * accounts nobody else on it has. Saved on change: it is one value, and the
 * page shows the result straight away.
 */
export function OrgPersonMemberLink({
  personId,
  current,
  members,
}: {
  personId: string;
  current: OrgLinkedMember | null;
  /** The accounts that are free to be linked. */
  members: OrgLinkedMember[];
}) {
  const t = useTranslations("pages.dashboardOrgChart.link");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const options = useMemo(() => (current ? [current, ...members] : members), [current, members]);
  const searchText = useMemo(
    () => new Map(options.map(({ id, name, email }) => [id, foldName(`${name} ${email}`)])),
    [options],
  );

  const choose = (memberId: string | null) => {
    setOpen(false);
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
    <div className="space-y-1.5">
      <Label htmlFor="org-person-member">{t("label")}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id="org-person-member"
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={pending}
            className="w-full justify-between font-normal"
          >
            <span className="min-w-0 truncate">
              {current ? `${current.name} · ${current.email}` : t("none")}
            </span>
            <ChevronsUpDown aria-hidden className="size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
          <Command
            // Enter on opening keeps what is there.
            defaultValue={current?.id ?? NONE}
            // Accents do not count, and every typed word must appear.
            filter={(id, search) => {
              const text = searchText.get(id) ?? "";
              return foldName(search).split(" ").every((word) => text.includes(word)) ? 1 : 0;
            }}
          >
            <CommandInput placeholder={t("search")} />
            <CommandList>
              <CommandEmpty className="px-3 py-3 text-center text-small text-soft-ink">
                {t("noneFree")}
              </CommandEmpty>
              <CommandGroup>
                <CommandItem value={NONE} onSelect={() => choose(null)}>
                  <Check aria-hidden className={cn("size-4", current && "opacity-0")} />
                  {t("none")}
                </CommandItem>
                {options.map(({ id, name, email }) => (
                  <CommandItem key={id} value={id} onSelect={() => choose(id)}>
                    <Check aria-hidden className={cn("size-4", id !== current?.id && "opacity-0")} />
                    <span className="min-w-0">
                      <span className="block break-words">{name}</span>
                      <span className="block text-caption text-soft-ink [overflow-wrap:anywhere]">
                        {email}
                      </span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <p className="text-caption text-soft-ink">{t("help")}</p>
    </div>
  );
}
