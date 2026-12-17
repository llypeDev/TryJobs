"use client";

import { useState } from "react";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

async function getCroppedBlob(
  imageSrc: string,
  crop: Area,
): Promise<Blob> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = reject;
    image.src = imageSrc;
  });

  const canvas = document.createElement("canvas");
  const size = Math.min(crop.width, crop.height);
  const outputSize = Math.min(size, 512);
  canvas.width = outputSize;
  canvas.height = outputSize;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");

  // JPEG has no transparency: without this, a transparent PNG turns black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outputSize, outputSize);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    outputSize,
    outputSize,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Crop failed"))),
      "image/jpeg",
      0.92,
    );
  });
}

type AvatarCropDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  imageSrc: string | null;
  onCropComplete: (blob: Blob) => void;
};

export function AvatarCropDialog({
  open,
  onOpenChange,
  imageSrc,
  onCropComplete,
}: AvatarCropDialogProps) {
  const t = useTranslations("ui.avatarCropDialog");

  if (!imageSrc) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex flex-col gap-0 overflow-hidden p-0"
        // Focus the dialog, not its first control: a focus ring on "zoom out"
        // read as a pressed button.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <DialogHeader className="shrink-0 px-5 pt-5 pr-14 pb-4 sm:px-6 sm:pt-6 sm:pr-14">
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="leading-5">{t("description")}</DialogDescription>
        </DialogHeader>
        {/* Keyed by image so every photo starts centred at 100%. */}
        <CropEditor
          key={imageSrc}
          imageSrc={imageSrc}
          onCancel={() => onOpenChange(false)}
          onCropComplete={onCropComplete}
        />
      </DialogContent>
    </Dialog>
  );
}

function CropEditor({
  imageSrc,
  onCancel,
  onCropComplete,
}: {
  imageSrc: string;
  onCancel: () => void;
  onCropComplete: (blob: Blob) => void;
}) {
  const t = useTranslations("ui.avatarCropDialog");
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [croppedArea, setCroppedArea] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);

  const progress = ((zoom - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM)) * 100;
  const pristine = zoom === MIN_ZOOM && crop.x === 0 && crop.y === 0;

  async function handleSave() {
    if (!croppedArea) return;
    setSaving(true);
    try {
      onCropComplete(await getCroppedBlob(imageSrc, croppedArea));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="min-h-0 overflow-y-auto px-5 sm:px-6">
        {/* Square stage, shrunk on short screens so the zoom controls and the
            buttons stay in view (17rem is everything around it). */}
        <div className="relative mx-auto aspect-square w-[max(10rem,min(100%,calc(85dvh-17rem)))] overflow-hidden rounded-[var(--radius-inner)] bg-near-ink">
          {/* `cover` keeps the photo under the whole circle, and leaving the
              media size to the library keeps the saved area equal to the one on
              screen: overriding it cropped portrait photos in the wrong place. */}
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            aspect={1}
            cropShape="round"
            showGrid={false}
            objectFit="cover"
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_, areaPixels) => setCroppedArea(areaPixels)}
            style={{
              cropAreaStyle: {
                border: "2px solid rgba(255,255,255,0.85)",
                color: "rgba(0,0,0,0.5)",
              },
            }}
          />
        </div>

        <div className="flex items-center gap-2.5 py-4">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - ZOOM_STEP))}
            disabled={zoom <= MIN_ZOOM}
            aria-label={t("zoomOut")}
          >
            <Minus />
          </Button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            style={{
              background: `linear-gradient(to right, var(--near-ink) ${progress}%, var(--mist-border) ${progress}%)`,
            }}
            className={cn(
              "h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              "[&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-pure-snow [&::-webkit-slider-thumb]:bg-near-ink [&::-webkit-slider-thumb]:shadow-sm",
              "[&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-pure-snow [&::-moz-range-thumb]:bg-near-ink [&::-moz-range-thumb]:shadow-sm",
            )}
            aria-label={t("zoomLevel")}
            aria-valuetext={`${Math.round(zoom * 100)}%`}
          />
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + ZOOM_STEP))}
            disabled={zoom >= MAX_ZOOM}
            aria-label={t("zoomIn")}
          >
            <Plus />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              setZoom(MIN_ZOOM);
              setCrop({ x: 0, y: 0 });
            }}
            disabled={pristine}
            aria-label={t("resetPosition")}
            title={t("resetPosition")}
          >
            <RotateCcw />
          </Button>
        </div>
      </div>

      <DialogFooter className="shrink-0 flex-row border-t border-hairline px-5 py-3 sm:px-6 sm:py-4 [&>*]:flex-1 sm:[&>*]:flex-none">
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          {t("cancel")}
        </Button>
        <Button type="button" onClick={handleSave} disabled={saving || !croppedArea}>
          {saving ? t("saving") : t("apply")}
        </Button>
      </DialogFooter>
    </>
  );
}
