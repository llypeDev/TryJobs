# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.9.1@sha256:25604fd712cf18f00d1c2caf7a614d212a8476cb386c14453aa6e7ceef70447f

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.9.1
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
