# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.15.0@sha256:640c8cb117ba28cb50bdd10c9355025fa20f994387d4a20b9eba932680a04a5c

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.15.0
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
