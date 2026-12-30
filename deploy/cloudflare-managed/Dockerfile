# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.16.0@sha256:6ae0a2cec13c1199d63dd0367f8c71cf89aea34038f595b60b9f7b5220c00f00

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.16.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
