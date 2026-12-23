# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.13.0@sha256:d2729f1531a4dcccc2b27fcb9b56ed47bb03740148960b46da4745006b5f99a1

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.13.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
