// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.9.1",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:25604fd712cf18f00d1c2caf7a614d212a8476cb386c14453aa6e7ceef70447f",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
