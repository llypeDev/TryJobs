"use client";

import { useCallback, useState } from "react";

/**
 * Tracks whether an `<img>` failed to load so the caller can draw a fallback.
 * `onError` alone misses images rendered on the server: they can fail before
 * React attaches the handler, which left the browser's broken-image icon on
 * screen. The ref checks for that on mount. Spread `imageProps` on the image.
 */
export function useImageFallback(src: string | null | undefined) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const ref = useCallback(
    (node: HTMLImageElement | null) => {
      if (!src || !node?.complete || node.naturalWidth > 0) return;
      // Firefox reports a 0 width for an SVG without intrinsic size, so only a
      // failed decode means the image is really broken.
      node.decode().catch(() => setFailedSrc(src));
    },
    [src],
  );
  const onError = useCallback(() => setFailedSrc(src ?? null), [src]);

  return {
    failed: Boolean(src) && failedSrc === src,
    imageProps: { ref, onError },
  };
}
