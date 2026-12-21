// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.11.0",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:143bd5271a3a9f7a7567b9e42a20e138d3d871a0d83bb79158029583d09f3bb0",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
