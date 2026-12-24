# Build context: the repository root.
FROM ghcr.io/llypedev/tryjobs:0.13.1@sha256:1ffa017bbb95c1758ca75e8bcc3765d73619956f049bbe99e46b75c862945760

COPY --chown=node:node deploy/cloudflare-managed/supervisor.mjs /app/supervisor.mjs

ENV STORAGE_PROVIDER=s3 TRYJOBS_VERSION=0.13.1
ENTRYPOINT ["node", "/app/supervisor.mjs"]
CMD []
