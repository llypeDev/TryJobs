// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.8.0",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:17d5ee5d9a0f914b9c6aab91312b9716fff719707c33833b17b327e0c41cfeee",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
