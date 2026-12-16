<p align="center">
  <img src="public/banner-tryjobs.webp" alt="TryJobs, a self-hosted applicant tracking system" width="1200" />
</p>

<p align="center">
  A self-hosted applicant tracking system for teams that want control over their hiring stack.
</p>

<p align="center">
  <a href="https://github.com/llypeDev/TryJobs/actions/workflows/ci.yml"><img src="https://github.com/llypeDev/TryJobs/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@tryjobs/cli"><img src="https://img.shields.io/npm/v/@tryjobs/cli?label=%40tryjobs%2Fcli" alt="npm version for @tryjobs/cli" /></a>
  <a href="https://github.com/llypeDev/TryJobs"><img src="https://img.shields.io/github/stars/llypeDev/TryJobs?style=flat" alt="GitHub stars" /></a>
</p>

<p align="center">
  <a href="https://docs.tryjobs.dev">Documentation</a> ·
  <a href="https://docs.tryjobs.dev/quickstart">Quickstart</a> ·
  <a href="https://docs.tryjobs.dev/self-hosting/overview">Self-hosting</a> ·
  <a href="https://docs.tryjobs.dev/developers/api-reference">API reference</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <a href="https://render.com/deploy?repo=https://github.com/llypeDev/TryJobs"><img src="https://img.shields.io/badge/Deploy-Render-46E3B7?logo=render&logoColor=white" alt="Deploy to Render" /></a>
  <a href="https://cloud.digitalocean.com/apps/new?repo=https://github.com/llypeDev/TryJobs/tree/main"><img src="https://img.shields.io/badge/Deploy-DigitalOcean-0080FF?logo=digitalocean&logoColor=white" alt="Deploy on DigitalOcean" /></a>
  <a href="#deployment"><img src="https://img.shields.io/badge/Self--host-Docker%20%2F%20Fly%20%2F%20Railway-2496ED?logo=docker&logoColor=white" alt="Self-host with Docker, Fly or Railway" /></a>
</p>

> **Public beta.** TryJobs is intended for small, self-hosted teams while the
> product and deployment workflows continue to mature. Review the [release
> readiness guide](docs/release-readiness.md), test upgrades on a disposable
> installation, and verify backups before importing real candidate data.

## What is TryJobs?

TryJobs is a self-hostable ATS for startups, agencies, and technical teams. It
keeps recruiting workflows, candidate data, documents, integrations, and
automation in one place, without a closed SaaS subscription.

## Product capabilities

| Area | Included capabilities |
| --- | --- |
| Recruiting | Jobs, application questions, candidate pipelines with stage kinds, a review queue, rejection reasons, interviews, offers, tasks, scorecards, talent pools, global search, and reports |
| Candidate experience | A career page builder with templates, embeddable widgets, SEO metadata, structured job data, and a candidate portal with password, magic link, OAuth, and passkey sign-in |
| Communication | A shared inbox with Google and Microsoft mailbox sync, email templates, calendars, video interviews, and Slack, Discord, and Telegram notifications |
| Documents and signatures | Document templates, generated offers, and native e-signature with multiple signers, reminders, and a signed copy with a certificate |
| Integrations and automation | ATS imports, storage, REST API, webhooks, automations, realtime events, and an MCP server so Claude, ChatGPT, Cursor, and VS Code can work in TryJobs with each person's own permissions |
| AI assistance | TryJobs AI chat, candidate matching and scoring with cited evidence, anonymization, and drafting; optional, human-reviewed, and bring-your-own provider (OpenAI, Anthropic, Google, Azure, Groq, Mistral, DeepSeek, Ollama, and any OpenAI-compatible API) |
| Security and privacy | RBAC with built-in and granular roles, MFA, passkeys, SSO, SCIM, API-key scopes, audit logs, consent, retention, export, and deletion workflows |
| Operations | A guided CLI installer, `tryjobs status`, health checks, backups, restores, and updates from the CLI or from Settings → Updates; works with no mail or AI provider configured |

See the [product documentation](https://docs.tryjobs.dev) for the complete
feature guide and integration-specific requirements. Provider credentials,
permissions, and commercial access are separate from product capability.

## Why self-host TryJobs?

- **Own your data.** Run TryJobs on infrastructure you control with PostgreSQL
  and local or S3-compatible storage.
- **Configure it for your team.** Adjust hiring pipelines, roles, templates,
  automations, and integrations from the dashboard.
- **Keep AI optional.** Core recruiting workflows do not require an AI provider;
  workspace AI keys are encrypted at rest when AI is enabled.
- **Operate transparently.** The repository includes the application, CLI,
  deployment assets, migrations, API contracts, and operational documentation.

## Privacy and compliance tooling

TryJobs includes tooling for candidate export, authenticated deletion requests,
permanent-erasure review, configurable retention, consent evidence, audit
trails, workspace-scoped legal notices, and human-reviewed AI assistance.

TryJobs provides compliance tooling, not legal advice. Each organization remains
responsible for its lawful basis, notices, processor contracts, international
transfers, retention decisions, production configuration, and legal obligations.
Read the [privacy documentation](https://docs.tryjobs.dev/security/privacy) and
[compliance checklist](https://docs.tryjobs.dev/security/privacy) before using
TryJobs with real candidate data.

## Deployment

### Self-host with the TryJobs CLI

The TryJobs CLI uses a version-pinned GHCR image; your VPS does not need to
compile Next.js or install the monorepo. On a fresh Linux host with Docker:

```bash
npm install -g @tryjobs/cli
tryjobs init
```

The guided installer checks the host, creates PostgreSQL, the migrator, web
app, scheduler, and optional Caddy topology, generates independent secrets,
runs migrations, and waits for public readiness. From the installation
directory, the same CLI manages health checks, backups, restores, upgrades, and
uninstallation:

```bash
tryjobs status
tryjobs backup
tryjobs update
tryjobs doctor
```

Read the [self-hosting guide](https://docs.tryjobs.dev/self-hosting/overview),
[CLI reference](https://docs.tryjobs.dev/deployment/cli), and
[operations guide](https://docs.tryjobs.dev/self-hosting/operations) before
production use. Prefer not to install anything globally? `npx @tryjobs/cli`
runs the same commands.

### Managed platforms

| Platform | Entry point | Notes |
| --- | --- | --- |
| Render | [Deploy to Render](https://render.com/deploy?repo=https://github.com/llypeDev/TryJobs) | Provisions web, scheduler, and managed PostgreSQL from `render.yaml`; S3-compatible storage is required for uploads. |
| DigitalOcean App Platform | [Deploy on DigitalOcean](https://cloud.digitalocean.com/apps/new?repo=https://github.com/llypeDev/TryJobs/tree/main) | Trial install from `.do/deploy.template.yaml` (single container, dev database); use `doctl` with `deploy/digitalocean/app.template.yaml` for production. S3-compatible storage is required for uploads. |
| Railway | `tryjobs deploy railway` | The CLI provisions the full multi-service topology through Railway's API. |
| Cloudflare Workers + Supabase (preview) | [Worker configuration](apps/web/wrangler.jsonc) | Runs TryJobs on Workers with external PostgreSQL, private S3-compatible storage, and Durable Objects for background jobs and realtime. |
| Cloudflare Containers + Supabase | [Managed deployment template](deploy/cloudflare-managed) | Runs TryJobs on Cloudflare-managed compute with Git deployment, external PostgreSQL, and private S3-compatible storage. |
| Cloudflare Tunnel | [Self-hosting template](deploy/cloudflare) · [Setup guide](https://docs.tryjobs.dev/self-hosting/cloudflare) | Runs on your VPS with no inbound HTTP ports, with bundled or external PostgreSQL. |
| Fly.io | `tryjobs deploy fly prepare` | Generates the deployment configuration; attach Managed Postgres and deploy. |

See the [cloud deployment guide](https://docs.tryjobs.dev/deployment/cloud) for
secrets, databases, storage, domains, and platform-specific recovery details.
TryJobs is not designed for serverless-only platforms such as Vercel because the
scheduler requires a persistent background process.

## Documentation

The user-facing manual is published at **[docs.tryjobs.dev](https://docs.tryjobs.dev)**.
Start with the [quickstart](https://docs.tryjobs.dev/quickstart), then choose the
[CLI reference](https://docs.tryjobs.dev/deployment/cli),
[cloud deployment guide](https://docs.tryjobs.dev/deployment/cloud), or
[API overview](https://docs.tryjobs.dev/developers/api-overview).

The manual's source lives in `apps/docs`, so documentation fixes are pull
requests like any other change.

## Stack

- Next.js App Router, React, TypeScript, and Turborepo
- Drizzle ORM with PostgreSQL 16
- Better Auth with workspace organizations and role-based permissions
- Tailwind CSS, shadcn/ui, and Radix UI
- Local or S3-compatible storage, including AWS S3, Cloudflare R2, and MinIO
- React Email over SMTP or Resend
- Vercel AI SDK with a bring-your-own model provider

## Contributing

Bug reports, fixes, documentation, and ideas are welcome. Read
[CONTRIBUTING.md](CONTRIBUTING.md) for local setup, checks, and migration
rules; AI coding agents should follow [AGENTS.md](AGENTS.md). Release
maintainers use [RELEASING.md](RELEASING.md).

## Project status and support

TryJobs is maintained by its contributors and currently targets small
self-hosted teams. We do not offer a hosted service, SLA, or managed recovery;
operators remain responsible for infrastructure, backups, access controls, and
legal obligations.

- Questions and ideas: [GitHub Discussions](https://github.com/llypeDev/TryJobs/discussions)
- Reproducible bugs: [GitHub Issues](https://github.com/llypeDev/TryJobs/issues/new/choose)
- Release notes: [CHANGELOG.md](CHANGELOG.md)
- Roadmap: [ROADMAP.md](ROADMAP.md)
- Security reports: privately, as described in [SECURITY.md](SECURITY.md)
- CLI package: [@tryjobs/cli on npm](https://www.npmjs.com/package/@tryjobs/cli)

## License

TryJobs is licensed under [MIT No Attribution (MIT-0)](LICENSE). You can use,
modify, rebrand, redistribute, or sell your own version without crediting TryJobs
or including the TryJobs license notice.

The TryJobs name and logo are brand assets of TryJobs and may not be used
without permission.
