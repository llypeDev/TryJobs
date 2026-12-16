// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.7.0",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:fbfd78b397878d5373ffe3700d36b549275d6350da0d90db0a2d643d95f766df",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
