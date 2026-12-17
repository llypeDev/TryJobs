"use client";

import { useId } from "react";
import { ImageUp, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useImageFallback } from "@/hooks/use-image-fallback";
import { useImageUpload } from "@/hooks/use-image-upload";
import { cn } from "@/lib/utils";

/**
 * Logo field with everything in view: the label, what to upload, the accepted
 * formats and the actions, none of them behind a hover or over the artwork.
 *
 * `square` puts the mark beside its text. `wide` stacks a wordmark tile over its
 * actions and draws it at about header size; `surface` pins the tile to the
 * theme that logo is for, whatever theme the viewer uses.
 */
export function LogoUpload({
  value,
  onChange,
  label,
  description,
  hint,
  shape = "square",
  surface,
  disabled,
  className,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  label: string;
  description?: string;
  /** Accepted formats and size. Defaults to the upload limits. */
  hint?: string;
  shape?: "square" | "wide";
  surface?: "light" | "dark";
  disabled?: boolean;
  className?: string;
}) {
  const t = useTranslations("ui.fileDropzone");
  const id = useId();
  const preview = useImageFallback(value);
  const { uploading, dragOver, openPicker, inputProps, dropProps } = useImageUpload({
    onUploaded: onChange,
    disabled,
  });
  const hasPreview = Boolean(value) && !preview.failed;
  const wide = shape === "wide";

  const labelText = (
    <p id={`${id}-label`} className="text-[13px] leading-5 font-medium text-near-ink">
      {label}
    </p>
  );
  const help = (
    <div id={`${id}-help`} className="space-y-0.5 text-xs text-muted-foreground">
      {preview.failed ? (
        <p role="alert" className="font-medium text-danger-ink">
          {t("previewFailed")}
        </p>
      ) : null}
      {description ? <p>{description}</p> : null}
      <p>{hint ?? t("defaultHint")}</p>
    </div>
  );
  const actions =
    disabled || (wide && !value) ? null : (
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="outline" size="sm" onClick={openPicker} disabled={uploading}>
          {uploading ? <Loader2 className="animate-spin" /> : value ? <RefreshCw /> : <ImageUp />}
          {uploading ? t("uploading") : value ? t("replace") : t("uploadImage")}
        </Button>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => onChange(null)}
            disabled={uploading}
            aria-label={t("removeImage")}
            title={t("removeImage")}
            className="text-muted-foreground hover:text-danger-ink"
          >
            <Trash2 />
          </Button>
        ) : null}
      </div>
    );

  const tileClass = cn(
    "flex items-center justify-center overflow-hidden rounded-[var(--radius-inner)] border bg-warm-paper text-soft-ink transition-colors",
    "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
    hasPreview ? "border-mist-border" : "border-dashed border-quiet-mist/60",
    dragOver && "border-near-ink bg-lime-wash",
    wide ? "min-h-24 w-full px-5 py-4" : "size-20 shrink-0",
    surface,
  );
  const tile = hasPreview ? (
    <div className={tileClass} {...dropProps}>
      {/* eslint-disable-next-line @next/next/no-img-element -- tenant upload, arbitrary aspect ratio */}
      <img
        src={value ?? undefined}
        alt={t("logoPreviewAlt")}
        {...preview.imageProps}
        className={wide ? "h-10 max-w-full object-contain" : "size-full object-contain p-2"}
      />
    </div>
  ) : (
    <button
      type="button"
      onClick={openPicker}
      disabled={disabled || uploading}
      aria-label={wide ? undefined : t("uploadImage")}
      aria-describedby={`${id}-help`}
      {...dropProps}
      className={cn(
        tileClass,
        "gap-3 hover:border-near-ink hover:text-near-ink disabled:pointer-events-none disabled:opacity-60",
      )}
    >
      {uploading ? (
        <Loader2 className="size-5 shrink-0 animate-spin" />
      ) : (
        <ImageUp className="size-5 shrink-0" />
      )}
      {wide ? (
        <span className="min-w-0 text-left text-sm font-medium text-near-ink">
          {uploading ? t("uploading") : dragOver ? t("dropToUpload") : t("dragAndDropOrBrowse")}
        </span>
      ) : null}
    </button>
  );

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-help`}
      className={cn(wide ? "min-w-0 space-y-2" : "flex items-start gap-4 sm:gap-5", className)}
    >
      {wide ? (
        <>
          {labelText}
          {tile}
          {actions}
          {help}
        </>
      ) : (
        <>
          {tile}
          <div className="min-w-0 flex-1 space-y-2.5">
            {labelText}
            {actions}
            {help}
          </div>
        </>
      )}
      <input {...inputProps} />
    </div>
  );
}
