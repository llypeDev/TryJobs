# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.7.0@sha256:fbfd78b397878d5373ffe3700d36b549275d6350da0d90db0a2d643d95f766df

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.7.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
