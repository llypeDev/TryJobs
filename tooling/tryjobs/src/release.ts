// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.6.2",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:123eee44abc982fc389664dde1023a825fd188691022f9f0ab0adb2cf052dba2",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
