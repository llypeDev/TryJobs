// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.16.0",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:6ae0a2cec13c1199d63dd0367f8c71cf89aea34038f595b60b9f7b5220c00f00",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
