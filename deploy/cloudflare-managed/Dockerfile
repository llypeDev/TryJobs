# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.12.0@sha256:4a8c4598151780344c0c4f972b2de85972bb00657a3cd806a00d05dcc331c189

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.12.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
