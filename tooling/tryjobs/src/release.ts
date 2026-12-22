// Generated from release-manifest.json by scripts/sync-release-assets.mjs.
// Do not edit by hand.
export type TryJobsRelease = {
  version: string;
  image: string;
  digest: string;
};

export const embeddedRelease: TryJobsRelease = {
  version: "0.12.0",
  image: "ghcr.io/llypedev/tryjobs",
  digest: "sha256:4a8c4598151780344c0c4f972b2de85972bb00657a3cd806a00d05dcc331c189",
};

export const releaseTagImage = (release: TryJobsRelease) => `${release.image}:${release.version}`;
export const releaseImage = (release: TryJobsRelease) => `${release.image}@${release.digest}`;
