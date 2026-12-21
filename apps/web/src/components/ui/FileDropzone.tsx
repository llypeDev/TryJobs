"use client";

import { ImageUp, Loader2, Pencil, RefreshCw, UploadCloud, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { useImageFallback } from "@/hooks/use-image-fallback";
import { useImageUpload } from "@/hooks/use-image-upload";
import { cn } from "@/lib/utils";

export function FileDropzone({
  value,
  onChange,
  aspect = "square",
  variant = "default",
  disabled,
  hint,
  className,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  /** "banner" and "portrait" show the whole image; "square" fills the frame. */
  aspect?: "square" | "banner" | "portrait";
  /** "avatar" = compact fixed-size square with a hover edit affordance, for logos sitting next to other fields. */
  variant?: "default" | "avatar";
  disabled?: boolean;
  hint?: string;
  className?: string;
}) {
  const t = useTranslations("ui.fileDropzone");
  const hintText = hint ?? t("defaultHint");
  const preview = useImageFallback(value);
  const { uploading, dragOver, openPicker, inputProps, dropProps } = useImageUpload({
    onUploaded: onChange,
    disabled,
  });

  const ratio = aspect === "banner" ? "aspect-[16/6] max-h-48" : "aspect-[4/3] max-h-64";
  const hasPreview = Boolean(value) && !preview.failed;

  // ---- Avatar: compact square with hover-to-edit overlay --------------------
  if (variant === "avatar") {
    return (
      <div className={cn("relative inline-block size-20 shrink-0", className)}>
        <div className="size-full overflow-hidden rounded-xl border bg-muted/30">
          {hasPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value ?? undefined}
              alt={t("logoPreviewAlt")}
              {...preview.imageProps}
              className="size-full object-contain p-2"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <ImageUp className="size-5" />
            </div>
          )}
        </div>
        {!disabled && (
          <>
            <button
              type="button"
              onClick={openPicker}
              disabled={uploading}
              aria-label={value ? t("replaceImage") : t("uploadImage")}
              title={hintText}
              className="absolute inset-0 flex items-center justify-center rounded-xl text-white opacity-0 transition-all duration-150 ease-out hover:bg-black/45 hover:opacity-100 focus-visible:opacity-100 focus-visible:bg-black/45 focus-visible:outline-none motion-reduce:transition-none"
            >
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Pencil className="size-4" />
              )}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange(null)}
                aria-label={t("removeImage")}
                className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-sm transition-colors hover:bg-rust/10 hover:text-rust"
              >
                <X className="size-3" />
              </button>
            )}
          </>
        )}
        <input {...inputProps} />
      </div>
    );
  }


  // ---- Filled: image preview + floating toolbar ----------------------------
  if (hasPreview) {
    return (
      <div className={cn("space-y-1.5", className)}>
        <div
          className={cn(
            "group relative w-full overflow-hidden rounded-2xl border bg-muted/30",
            ratio,
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value ?? undefined}
            alt={t("imagePreviewAlt")}
            {...preview.imageProps}
            className={cn(
              "size-full",
              aspect === "square" ? "object-cover" : "object-contain p-2",
            )}
          />
          {!disabled && (
            <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5 rounded-xl bg-card/85 p-1 shadow-sm backdrop-blur-sm transition-all duration-200 ease-out group-hover:bg-card motion-reduce:transition-none">
              <button
                type="button"
                onClick={openPicker}
                disabled={uploading}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.97] motion-reduce:transition-none"
              >
                {uploading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="size-3.5" />
                )}
                {t("replace")}
              </button>
              <button
                type="button"
                onClick={() => onChange(null)}
                aria-label={t("removeImage")}
                className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-rust/10 hover:text-rust active:scale-[0.97] motion-reduce:transition-none"
              >
                <X className="size-4" />
              </button>
            </div>
          )}
          <input {...inputProps} />
        </div>
      </div>
    );
  }

  // ---- Empty: spacious drop zone -------------------------------------------
  return (
    <div className={cn("space-y-1.5", className)}>
      <button
        type="button"
        onClick={openPicker}
        disabled={disabled || uploading}
        {...dropProps}
        // No overflow-hidden: it would let the ratio clip the icon and the hint in
        // a narrow column instead of growing with them.
        className={cn(
          "relative flex w-full flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-all duration-200 ease-out will-change-transform motion-reduce:transition-none",
          ratio,
          dragOver
            ? "scale-[1.01] border-pine bg-sage/50"
            : "border-input bg-muted/30 hover:border-ring hover:bg-muted/50",
          (disabled || uploading) && "pointer-events-none opacity-70",
        )}
      >
        {/* Drag shimmer */}
        {dragOver && (
          <span className="pointer-events-none absolute inset-0 animate-pulse rounded-[inherit] bg-gradient-to-br from-transparent via-white/30 to-transparent motion-reduce:animate-none" />
        )}

        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-full transition-colors duration-200 motion-reduce:transition-none",
            dragOver ? "bg-primary text-primary-foreground" : "bg-sage text-sage-ink",
          )}
        >
          {uploading ? (
            <Loader2 className="size-5 animate-spin" />
          ) : dragOver ? (
            <UploadCloud className="size-5" />
          ) : (
            <ImageUp className="size-5" />
          )}
        </span>
        <span className="space-y-0.5">
          <span className="block text-sm font-medium text-foreground">
            {uploading
              ? t("uploading")
              : dragOver
                ? t("dropToUpload")
                : t("dragAndDropOrBrowse")}
          </span>
          {hintText && !uploading && (
            <span className="block text-xs text-muted-foreground">{hintText}</span>
          )}
        </span>
      </button>
      <input {...inputProps} />
    </div>
  );
}
