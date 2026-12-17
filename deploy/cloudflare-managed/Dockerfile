# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.8.0@sha256:17d5ee5d9a0f914b9c6aab91312b9716fff719707c33833b17b327e0c41cfeee

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.8.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
