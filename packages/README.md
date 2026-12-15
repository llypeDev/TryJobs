# TryJobs Packages

Shared packages for the TryJobs monorepo.

These packages define the stable boundaries that make TryJobs easy to self-host, customize, and run as managed cloud.

## Packages

| Package | Status | Description |
|---------|--------|-------------|
| `@tryjobs/db` | **Complete** | Drizzle schema, migrations, seed helpers and the database client. Read [db/AGENTS.md](db/AGENTS.md) before changing migrations. |
| `@tryjobs/auth` | **Complete** | Better Auth integration — email/password, magic link, Google OAuth, passkeys (WebAuthn), 2FA (TOTP), SSO/OIDC+SAML, organization plugin, workspace membership, roles & permissions. |
| `@tryjobs/api` | **Complete** | Framework-agnostic contracts for REST API v1 — API key auth (tryjobs_pk_/sk_), scopes, pagination, error envelope, HMAC webhook signing. |
| `@tryjobs/emails` | **Complete** | React Email templates, the sender (SMTP or Resend, with a console fallback) and inbound email handling. |
| `@tryjobs/storage` | **Complete** | Abstract storage adapters — local filesystem + S3/R2/MinIO with presigned URLs. |
| `@tryjobs/config` | **Complete** | Fail-fast runtime configuration: environment parsing, the canonical public origin and production checks. |
| `@tryjobs/ui` | **Placeholder** | Shared UI primitives and design tokens. |
| `@tryjobs/validators` | **Placeholder** | Shared Zod schemas for forms and API inputs. |

## Architecture

Each package is independently importable. The web app (`apps/web`) consumes them via workspace protocol (`@tryjobs/*`). Packages should never import from `apps/` or from each other in ways that create cycles.

## Import convention

```ts
// From app code:
import { db } from "@tryjobs/db";
import { auth } from "@tryjobs/auth";
import { sendEmail } from "@tryjobs/emails";
import { getStorageAdapter } from "@tryjobs/storage";
```
