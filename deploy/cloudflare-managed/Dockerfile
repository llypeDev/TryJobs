# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.10.0@sha256:85297c582d29cb048963af691d43ee676b090a334dac11081ab8fca632d61ffb

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.10.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
