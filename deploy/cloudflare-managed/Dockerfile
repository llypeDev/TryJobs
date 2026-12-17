# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.9.0@sha256:1c0c90cb83da316c961bd8b4d4a2c5173a7ba4043f3710f0192cf816e5a2a55b

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.9.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
