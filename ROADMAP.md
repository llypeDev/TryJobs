# Roadmap

Where TryJobs is going. What already shipped is in the [changelog](CHANGELOG.md)
and the [documentation](https://docs.tryjobs.dev); this page is only about what
comes next. Saved report views and task queues, the Email & messages settings,
import preview and merge, proactive AI briefs, custom fields and job
requisitions shipped in 0.7.0, the settings for each job site in 0.8.0,
Brazilian Portuguese by default in 0.9.0, candidate sign-up plus
applications from Indeed and Talent.com in 0.10.0, the org chart with job
access by unit in 0.11.0, confidential jobs with people tags in 0.12.0, the job
site behind each application in 0.13.0, Design System components to install in
other projects in 0.14.0, job templates plus the area each member serves in
0.15.0, and invitations from the org chart plus requisitions that start from a
job template in 0.16.0.

_Last reviewed: 2026-12-30. Current release: 0.16.0._

Plans change as we learn. Work in progress is tracked in
[issues](https://github.com/llypeDev/TryJobs/issues) and
[milestones](https://github.com/llypeDev/TryJobs/milestones); ideas start in
[Discussions](https://github.com/llypeDev/TryJobs/discussions/categories/ideas).

## Next

Ordered roughly by priority. Each item is done when the stated outcome works
end to end, through the interface and the API.

- **Interview self-scheduling.** A recruiter proposes slots from interviewer
  availability, the candidate books one, and reminders go out through the
  normal email path.
- **Career-page custom domains.** Serve a careers site from a verified domain
  with automatic TLS, with draft and publish for page changes.
- **Rubric editor screens.** Creating and publishing versioned evaluation
  rubrics already works behind the scenes (server actions, schema and version
  gates). What remains is the dashboard editor: build, preview, version and
  publish a rubric without changing feedback recorded against an earlier
  version.
- **More reusable templates.** Versioned interview-kit, scorecard and automation
  templates that a team applies to new jobs, as
  [job templates](https://docs.tryjobs.dev/product/jobs#job-templates) already do
  for the description, the application form and the stages.
- **Language defaults for emails.** A default language for candidate emails
  and messages at the workspace, job and offer level, so a French-speaking
  team doesn't have to set each candidate's language by hand.
- **Filter by custom fields.** Filter the candidates directory and saved views
  by candidate custom fields.
- **Wider API for automations.** More REST endpoints and MCP tools for
  automation platforms such as n8n and Zapier, starting with the job hiring team, candidate imports
  (stage, preview, confirm and resume) and the requisition actions that are
  dashboard-only today (reassign, create a job from a requisition), so
  integrations can route and preprocess data themselves.
- **Volunteer programs.** Recruit and manage volunteers next to paid roles:
  volunteer openings, sign-ups, availability and onboarding, for associations
  and nonprofits that run on both.
- **More integrations.** Ready-made connections for the tools small teams and
  associations already use, such as more calendar, storage, messaging and
  automation providers.

## Later

- **Integration SDK.** Stable contracts so community adapters for email,
  calendars, storage, notifications and imports can live outside the core.
- **Larger deployment profiles.** Tested guidance for external PostgreSQL,
  separate workers, object storage and load balancing.
- **Job-board distribution** through official provider APIs only.
- **TryJobs Cloud**, an optional hosted service. Self-hosting stays first-class
  and never depends on it.

## Not planned

- Payroll, benefits, time tracking or a full HRIS.
- A proprietary candidate database, or scraping LinkedIn, job boards or social
  networks.
- Hiring decisions made without a person reviewing them.
- Feature parity with every enterprise ATS. TryJobs is built first for small,
  technical, privacy-conscious teams.

## Principles

| Principle | What it means |
| --- | --- |
| Self-hosting is first-class | Core workflows never require a hosted TryJobs service or a paid AI provider. |
| AI proposes, people decide | TryJobs drafts, ranks and summarizes; it does not make hiring decisions on its own. |
| Integrations fail recoverably | A provider outage never loses the ATS record; retries and reconnects are features. |
| Provider terms are a boundary | Sourcing and publishing use authorized APIs only. |

## Suggesting something

Open an idea in [Discussions](https://github.com/llypeDev/TryJobs/discussions/categories/ideas)
with the problem you are trying to solve, who has it, and how you handle it
today. Agreed work becomes an issue in a milestone.
