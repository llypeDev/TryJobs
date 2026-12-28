// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.14.0",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:b0f9286aa90d278f5c23e5e7158df5da3915f7352057b4c677c372986b9aa037",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
