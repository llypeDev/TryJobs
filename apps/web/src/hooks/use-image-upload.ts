"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useTranslations } from "next-intl";

import { toast } from "@/lib/notification-island/toast";
import { getImageFileValidationError } from "@/lib/storage-validation";
import { sniffImageFile } from "@/lib/upload-content";

type PresignResponse = { uploadUrl: string; fileUrl: string; key: string };

async function uploadImage(file: File, contentType: string): Promise<string> {
  const presign = await fetch("/api/storage/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "image",
      filename: file.name,
      contentType,
      contentLength: file.size,
    }),
  });

  if (!presign.ok) {
    throw new Error("Could not prepare the upload.");
  }

  const data = (await presign.json()) as PresignResponse;

  const put = await fetch(data.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });

  if (!put.ok) {
    throw new Error("Upload failed. Try again.");
  }

  return data.fileUrl;
}

/**
 * Pick-or-drop upload of one workspace image, shared by every image control.
 * The type comes from the file's bytes: the browser derives `File.type` from
 * the extension, so a mislabelled file used to upload fine and never show.
 */
export function useImageUpload({
  onUploaded,
  disabled,
}: {
  onUploaded: (url: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("ui.fileDropzone");
  const tStorage = useTranslations("labels.storageValidation");
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  async function handleFile(file: File | null) {
    if (!file || disabled || uploading) return;
    setUploading(true);
    try {
      const type = (await sniffImageFile(file)) ?? "";
      const error = getImageFileValidationError({ type, size: file.size }, tStorage);
      if (error) {
        toast.error(error);
        return;
      }
      onUploaded(await uploadImage(file, type));
    } catch {
      toast.error(t("uploadFailed"));
    } finally {
      setUploading(false);
    }
  }

  return {
    uploading,
    dragOver,
    openPicker: () => inputRef.current?.click(),
    inputProps: {
      ref: inputRef,
      type: "file" as const,
      accept: "image/png,image/jpeg,image/svg+xml,image/webp",
      className: "sr-only",
      // The visible button opens the picker; this keeps one tab stop.
      tabIndex: -1,
      "aria-hidden": true,
      disabled,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        void handleFile(event.target.files?.[0] ?? null);
        event.target.value = "";
      },
    },
    dropProps: {
      onDragOver: (event: DragEvent) => {
        event.preventDefault();
        if (!disabled) setDragOver(true);
      },
      onDragLeave: () => setDragOver(false),
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        setDragOver(false);
        void handleFile(event.dataTransfer.files?.[0] ?? null);
      },
    },
  };
}
