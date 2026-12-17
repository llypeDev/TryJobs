// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.9.0",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:1c0c90cb83da316c961bd8b4d4a2c5173a7ba4043f3710f0192cf816e5a2a55b",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
