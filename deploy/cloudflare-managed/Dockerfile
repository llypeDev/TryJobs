# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.11.0@sha256:143bd5271a3a9f7a7567b9e42a20e138d3d871a0d83bb79158029583d09f3bb0

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.11.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
