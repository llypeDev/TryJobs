// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.13.0",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:d2729f1531a4dcccc2b27fcb9b56ed47bb03740148960b46da4745006b5f99a1",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
