import { isWorkspaceStorageKey } from "@/lib/storage-validation";

type StoredFileKind = "resumes" | "images";

/**
 * The storage key behind the address of a stored file, or null when it is not
 * a file of this workspace. Files are saved as `/api/storage/file?key=…`,
 * `/api/storage/image?key=…`, `/uploads/<key>` or by their path in the bucket.
 */
export function workspaceStorageKeyFromUrl(
  workspaceId: string,
  fileUrl: string,
  kinds: readonly StoredFileKind[] = ["resumes", "images"],
): string | null {
  const key = keyInUrl(fileUrl);
  return key && kinds.some((kind) => isWorkspaceStorageKey(workspaceId, key, kind)) ? key : null;
}

function keyInUrl(fileUrl: string): string | null {
  try {
    const url = new URL(fileUrl, "http://tryjobs.internal");
    if (/^\/api\/storage\/(file|image)$/.test(url.pathname)) return url.searchParams.get("key");
    return keyInPath(decodeURIComponent(url.pathname));
  } catch {
    return keyInPath(fileUrl);
  }
}

function keyInPath(path: string): string | null {
  const start = path.indexOf("workspaces/");
  return start >= 0 ? path.slice(start) : null;
}
