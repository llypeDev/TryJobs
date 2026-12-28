# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.14.0@sha256:b0f9286aa90d278f5c23e5e7158df5da3915f7352057b4c677c372986b9aa037

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.14.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
