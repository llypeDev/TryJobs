# Localization

The English source catalogs are `apps/web/messages/en.json` and `packages/emails/messages/en.json`. The application uses `es.json`, `pt-BR.json`, `de.json`, `fr.json`, and `nl-NL.json` from the same directory for translations. Catalogs contain nested JSON messages grouped by namespace.

## Connect Crowdin

1. Create a file-based Crowdin project with English as its source language. Add Spanish, Portuguese (Brazil), German, French, and Dutch as target languages.
2. Install the GitHub integration in Crowdin and connect the repository in source and translation files mode. Select the branch to synchronize. The root `crowdin.yml` supplies the file paths and maps Brazilian Portuguese and Dutch to TryJobs's filenames.
3. Import any existing target translations into Crowdin. Check the import results and review their translation status, especially where a catalog contains English fallback text.
4. Run a test synchronization. Check that Crowdin exports each catalog to the expected filename and preserves its nested keys and ICU messages. Review the first pull request before enabling regular synchronization.
5. Invite translators and reviewers. Set the ICU syntax check to error in Crowdin's QA settings and agree on terminology and approval requirements.

Crowdin and its GitHub integration must be configured outside this repository. Do not commit API tokens. For local CLI use, provide credentials through Crowdin's supported environment variables or a separate local credentials file. See Crowdin's [GitHub integration guide](https://support.crowdin.com/github-integration/), [configuration reference](https://support.crowdin.com/developer/configuration-file/), and [QA settings](https://support.crowdin.com/project-settings/qa-checks/).

## Writing and reviewing messages

Add source messages in English and keep keys stable when their meaning has not changed. Use complete messages instead of joining fragments so translators can change word order. Preserve placeholders, rich text tags, and ICU syntax; translate the surrounding text and plural forms. Add context in Crowdin when a short label is ambiguous. Review translations in the interface for meaning, truncation, and plural behavior, then run the repository checks before merging a translation pull request.

When adding a language, update the application locale configuration and the Crowdin project. Add a mapping in `crowdin.yml` if its exported filename differs from Crowdin's two-letter code. Check the generated path before merging.

## Release status

The web app interface is migrated to translation messages and translated into Spanish, Brazilian Portuguese, German, French, and Dutch. Run `pnpm --filter web check:i18n` and `pnpm --filter web check:i18n:references` before merging; CI runs both.

The app opens in Brazilian Portuguese. `defaultEmailLocale` in `packages/config/src/email-locale.ts` is the only place that sets it: pages, emails, background jobs and new career sites all read it. English stays the source language of the catalogs and the fallback for a missing key. The default currency, pay period and time zone are next to it, in `regional-defaults.ts`.

People pick another language in three places: the language menu on the sign-in screens, the footer of onboarding, and the account page. The choice is stored in a browser cookie. With no cookie, TryJobs uses the default language and ignores the browser's `Accept-Language`, so an English browser in Brazil still gets Portuguese. Public career pages use the language chosen for the career site. The document `lang` attribute follows the active language. Saving the choice to the user's profile is not implemented yet.

## Text that stays in English in the code

Some text is written in English in the code because the REST API, the MCP tools or the logs return it as is. The app translates it at the last step:

- **Errors thrown by services.** `server.errors` holds one entry per message. The key comes from the English text (`apps/web/src/i18n/error-key.ts`): numbers and quoted names become `{n1}` and `{q1}`. Server actions call `errorText`, `issueText` or `localizeErrorText` from `i18n/error-text.ts`; components that show an API error or a saved one call `useErrorText`. To translate one more message, add its entry; a message with no entry is shown in English.
- **Registries**: permissions and role descriptions (`labels.permissions`), integrations (`labels.integrations`), default rejection reasons (`labels.rejectionReasons.defaults`) and default stage names (`labels.pipeline.stages`). Tests fail when a registry and the catalog differ. A stage or reason that still has its default name is translated; one the workspace renamed is shown as written.
- **The built-in candidate score.** The sentences are templates in `apps/web/src/lib/evaluation/evaluation-text.ts`. The engine stores the English sentence; `useEvaluationText` recognizes it and shows the message of the same name in `features.evaluationText`, so scores saved earlier are translated too. A test fails when the engine writes a sentence without a template.

Messages for a group of readers with no shared language (Slack, Discord, Telegram, scheduled reports, the completion certificate, signature emails) use the default language.

## Known gaps

- New strings since the last Crowdin sync hold English text in `es`, `de`, `fr` and `nl-NL`.
- Text written for AI models (tool manifests, prompts) and operator diagnostics stay in English.
- The CLI and the public documentation site are in English.
- The built-in resume evaluation reads resumes in English, Spanish and Brazilian Portuguese. In other languages it recognizes dates, but few headings and degrees, so those resumes are scored with less evidence.
- `apps/web/src/lib/evaluation/job-intent.ts`, which suggests criteria from a job description, reads English and Spanish only. No screen uses it yet.
