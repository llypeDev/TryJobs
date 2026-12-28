"use client";

import { useMemo, useState } from "react";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

import type { JobTemplateOption } from "./shared";
import { foldTitle } from "./title";

/** Picks one template of the library, searching by name, job title, role code or department. */
export function JobTemplateCombobox({
  id,
  options,
  value,
  onChange,
  disabled,
  className,
}: {
  id?: string;
  options: readonly JobTemplateOption[];
  value: string | null;
  onChange: (templateId: string | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const t = useTranslations("jobs.templates.picker");
  const tList = useTranslations("jobs.templates.list");
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.id === value) ?? null;
  const searchText = useMemo(
    () =>
      new Map(
        options.map((option) => [
          option.id,
          foldTitle([option.name, option.title, option.roleCode, option.department].filter(Boolean).join(" ")),
        ]),
      ),
    [options],
  );

  function choose(next: string | null) {
    setOpen(false);
    if (next !== value) onChange(next);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn("h-10 w-full justify-between rounded-lg bg-card px-3.5 font-normal", className)}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected?.name ?? t("placeholder")}
          </span>
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command
          // Accents and "(a)" endings do not count, and every typed word must appear.
          filter={(itemId, search) => {
            const text = searchText.get(itemId);
            if (text === undefined) return search.trim() ? 0 : 1;
            return foldTitle(search).split(" ").every((word) => text.includes(word)) ? 1 : 0;
          }}
        >
          <CommandInput placeholder={t("search")} />
          <CommandList>
            <CommandEmpty className="py-3 text-center text-sm text-muted-foreground">{t("noResults")}</CommandEmpty>
            <CommandGroup>
              {selected ? (
                <CommandItem value="blank" onSelect={() => choose(null)}>
                  <span aria-hidden className="size-4" />
                  {t("blank")}
                </CommandItem>
              ) : null}
              {options.map((option) => {
                const detail = [option.roleCode ? tList("code", { code: option.roleCode }) : null, option.department]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <CommandItem key={option.id} value={option.id} onSelect={() => choose(option.id)}>
                    <Check aria-hidden className={cn("size-4", option.id === value ? "opacity-100" : "opacity-0")} />
                    <span className="min-w-0">
                      <span className="block break-words">{option.name}</span>
                      {detail ? <span className="block text-xs text-muted-foreground">{detail}</span> : null}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
