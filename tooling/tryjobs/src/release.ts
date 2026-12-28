// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.15.0",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:640c8cb117ba28cb50bdd10c9355025fa20f994387d4a20b9eba932680a04a5c",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
