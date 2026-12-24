"use client";

import { X } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Several short values in one field. Enter or comma adds; Backspace in an empty
 * field removes the last one. A repeated value shakes the one already there.
 */
export function TagInput({
  label,
  value,
  onValueChange,
  placeholder,
  hint = "Pressione Enter para adicionar.",
  className,
}: {
  label: string;
  value: string[];
  onValueChange: (value: string[]) => void;
  placeholder?: string;
  hint?: string;
  className?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  // The count restarts the animation when the same value is repeated twice.
  const [repeated, setRepeated] = useState({ tag: "", count: 0 });
  const [notice, setNotice] = useState("");

  function add(text: string) {
    const tag = text.trim();
    if (!tag) return;
    const existing = value.find((item) => item.toLowerCase() === tag.toLowerCase());
    if (existing) {
      setRepeated(({ count }) => ({ tag: existing, count: count + 1 }));
      setNotice(`${existing} já está na lista`);
    } else {
      onValueChange([...value, tag]);
      setNotice(`${tag} adicionado`);
    }
    setDraft("");
  }

  function remove(tag: string) {
    onValueChange(value.filter((item) => item !== tag));
    setNotice(`${tag} removido`);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter that confirms an accent or a suggestion is not an answer yet.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add(draft);
    } else if (event.key === "Backspace" && draft === "" && value.length > 0) {
      remove(value[value.length - 1]);
    }
  }

  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-[var(--radius-btn)] border border-mist-border bg-pure-snow px-2 py-1.5 transition-shadow focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        {value.map((tag) => (
          <span
            key={repeated.tag === tag ? `${tag}-${repeated.count}` : tag}
            className={cn("inline-flex max-w-full items-center gap-1 rounded-full bg-soft-kraft py-0.5 pr-1 pl-2.5 text-caption font-medium text-near-ink", repeated.tag === tag ? "motion-shake" : "motion-pop")}
          >
            <span className="break-words">{tag}</span>
            <button
              type="button"
              aria-label={`Remover ${tag}`}
              onClick={() => remove(tag)}
              className="grid size-5 shrink-0 place-items-center rounded-full text-soft-ink outline-none transition-colors hover:bg-mist-border hover:text-near-ink focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X aria-hidden className="size-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          placeholder={value.length === 0 ? placeholder : undefined}
          aria-describedby={`${id}-hint`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => add(draft)}
          className="h-6 min-w-24 flex-1 bg-transparent px-1 text-body text-near-ink outline-none placeholder:text-faint-ink"
        />
      </div>
      <p id={`${id}-hint`} className="text-caption text-soft-ink">
        {hint}
      </p>
      <span aria-live="polite" className="sr-only">
        {notice}
      </span>
    </div>
  );
}
