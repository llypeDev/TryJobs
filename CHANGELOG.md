# Changelog

All notable changes to TryJobs are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Each version section is also the body of its GitHub Release: the release
workflow copies the section for the tag it publishes, so write it for
operators. How to cut a release is in [RELEASING.md](RELEASING.md). The
`@tryjobs/cli` package has its own changelog in
[tooling/tryjobs/CHANGELOG.md](tooling/tryjobs/CHANGELOG.md).

## [Unreleased]

## [0.16.0] - 2026-12-30

This release ties accounts to the org chart: invite hundreds of people by employee number, with the role suggested by their job title, and suspend whoever leaves when you load the chart. Requisitions can also start from a job template. Two additive database migrations (`0190` and `0191`) run automatically on start. **Before updating**, take a backup (`tryjobs backup`) and check the pay kept in your job templates, because whoever can create requisitions will see the pay of the template they choose (under Added). **After updating**, read the list of accounts the next time you load the org chart, because the checkbox that suspends whoever left comes selected (under Added). If a report scheduled by someone who lost access still matters, schedule it again, because it is no longer sent (under Security). Nobody's role changes with the update.

### Added

- **Invite people from the org chart.** The **Invite** panel now finds people by name, job title or employee number, and counts who has no account yet for each role. Download them as a spreadsheet, fill in the emails and import it back: each account is linked to the right person when they accept, so a store manager sees their store from the first sign-in. It needs **Invite members**, **View the org chart** and a role that is not limited to some jobs. See [Accounts for people on the chart](https://docs.tryjobs.dev/product/org-chart#accounts-for-people-on-the-chart). One additive database migration (`0190`) runs automatically on start.
- **Say which job titles each role is for.** In the role editor, under **Job titles**. When you invite someone from the org chart, the role of their job title comes already chosen. A job title gives nobody access by itself, and your roles start with none. The members list also points out who changed job title and now belongs in another role.
- **Suspend whoever left when you load the org chart, and give access back to whoever returned.** Before importing, the dialog lists whose accounts would change, and a checkbox decides whether they do. It comes **selected**, except when the file leaves out at least 20 people and more than 20% of the chart. Pending invitations to people who left are canceled. Your own account, accounts whose role is not below yours and any status set by hand or through SCIM are never changed.
- **Resend every pending invitation at once**, or only the ones whose email could not be sent, which are now marked. Until now each one had to be resent by itself.
- **Start a requisition from a job template.** The requisition form has a new first field, **Job template**. Pick the role there, or accept the template TryJobs offers for the title you type, and the title, employment type and workplace come filled in, with the department, place and pay when the template has them. The job description is there to read before asking. When the requisition is approved, the job is created from the same template unless someone picks another. Everyone who can create requisitions (`requisitions:request`) now sees the names of the templates and the pay kept in the one they choose, within the departments of their role. See [Create a requisition](https://docs.tryjobs.dev/product/requisitions#create-a-requisition). One additive database migration (`0191`) runs automatically on start.

### Changed

- **Long lists of invitations go out in groups**, with the number already sent and a button to stop. Someone the server refuses stays on the list with the reason. The members and invitations lists show 50 rows at a time, the search finds pending invitations too and ignores accents, and a **to review** filter shows only the members whose link to the org chart needs attention.
- **The invitation email names a custom role** by its name, such as Store manager, and greets people invited from the org chart by their first name. Their full name comes filled in when they accept.
- **Choosing which account a person on the org chart signs in with** now has a search, and lists only the accounts nobody else has. With hundreds of members, the old list covered the whole screen.
- **Importing from Pandapé suggests better meanings for the stages.** A stage named after the PI survey alone, such as “Pesquisa PI”, is suggested as screening and no longer as an interview. An assessment or a pre-selection that comes after the interviews is suggested as another step, so candidates do not see their application go back to an earlier phase. You still confirm every stage, and what you already imported does not change.

### Fixed

- **The file of invitations can come straight from Excel.** It now takes `.xlsx` and the CSV that Excel saves in Portuguese and other languages, with semicolons and accents. Before, those files were read as having no valid email.
- **A list of invitations with no header no longer loses its first address** when it has “mail” in it, such as a Gmail one.

### Security

- **People who lost access no longer get automatic emails about candidates.** A suspended, inactive or removed member could no longer sign in, but still received by email the reminders and changes of interviews they were on, with the internal notes, the requests for overdue feedback, and the signed copy of documents they had sent for signature. The reports a suspended or inactive member had scheduled kept going out too: they are now skipped, and the run records why. If a schedule still matters, someone with access should create it again.

## [0.15.0] - 2026-12-28

This release lets a company with many branches give each person access to their own part of it: a store manager follows their store, and an HR partner follows the branches of the managers they look after. It also adds job templates, which can come from Pandapé, so a job starts with the form filled in. Two additive database migrations (`0188` and `0189`) run automatically on start. **Before updating**, take a backup (`tryjobs backup`) and check the custom roles that can manage email templates, because they will be able to change job templates too (under Changed). **After updating**, whoever invites people has to pick their role, and roles limited to their own unit see more requisitions (both under Changed). If you tuned the Admin role, an Owner has to grant it the new permission (under Added). Nobody's role changes with the update.

### Added

- **Job templates.** Keep one template per role, and whoever opens a job picks it and gets the form filled in: title, department, location, description, requirements, pay, application form, screening questions, custom fields and stages. The library is under **Hiring → Jobs → Templates**. Start a template from scratch, or keep any job with **Save as template** in its menu. A confidential job cannot become one. Templates can also be chosen when creating a job from an approved requisition and when opening a confidential replacement from the org chart. Everyone who can create jobs can use them, and sees the pay kept in them. See [Job templates](https://docs.tryjobs.dev/product/jobs#job-templates). One additive database migration (`0188`) runs automatically on start.
- **Import vacancy models from Pandapé as job templates.** Under **Hiring → Jobs → Templates → Import from Pandapé**, with Pandapé's API client ID and secret, which are not stored. Versions of the same role become one template, roles you hired for without a model can come too, and running it again duplicates nothing. The sex, age and years of experience asked for in Pandapé are left out on purpose. See [Import job templates](https://docs.tryjobs.dev/integrations/pandape#import-job-templates).
- **Say which area each HR partner or recruiter looks after.** In **Settings → Members & roles**, the menu of a member now has **Area served**: pick managers, branches or units of the org chart. A manager brings every branch they lead and follows the chart when it changes, so serving a regional manager is enough to follow all of their stores. It counts for roles with the access **Assigned jobs and own unit**, who then see the jobs, candidates, requisitions and people of that area. The members list shows who serves what, who has no area yet, and whose area needs a review because a manager or unit left the chart. See [The area a member serves](https://docs.tryjobs.dev/product/org-chart#the-area-a-member-serves). One additive database migration (`0189`) runs automatically on start.
- **New permission: Set the areas members serve** (`org_coverage:manage`). Owner and Admin hold it by default, and other roles get it only when you grant it. An Admin role you tuned does not receive it: an Owner grants it.
- **Five templates to start a role from:** store manager, head office or warehouse manager, HR partner, HR partner lead, and site recruiter. Pick one under **Start from** in a new role, check the permissions and save. Your existing roles do not change.
- **Requisitions say which unit of the org chart they are for**, and the job created from one goes to that unit, so the manager of a store sees the job of their store. Someone whose role is limited to their own unit has to set it, and finds it filled in when they answer for a single one. Requisitions you already have come without a unit, and a draft can still be given one. The form asks only when the workspace has an org chart, and the REST API and MCP do not set it.

### Changed

- **The permission “Manage email templates” is now called “Manage templates”, because it also covers job templates.** The key is still `templates:manage`, and Owners, Admins and Recruiters hold it by default. Custom roles that already have it can now change the job templates too: check them under **Settings → Members & roles → Roles** if that is not what you want.
- **Invitations, the invite link and direct member creation no longer come with Recruiter chosen.** Whoever invites picks the role, so nobody gets access to every job by oversight. An invite link that is already on keeps its role. In a CSV file of invitations, the `role` column now also takes the name of a role, such as `Store manager`, and a role the workspace does not have waits for you to choose one instead of becoming Recruiter.
- **A custom role can only be deleted when no member has it.** Deleting one used to move its members to Recruiter, which could give them access to every job. Give them another role first.
- **A role limited to its own unit places jobs only inside its part of the org chart**, and cannot take a job out of it. Until now it could pick any unit, which took the job out of the member's sight and into that of people who had not asked for it. A job the member creates, also with TryJobs AI or the API, goes to their unit by itself when they answer for a single one.
- **A role limited to its own unit sees more requisitions:** those asked for by the people who report to the member and those for the area they serve. It used to see only the ones the member took part in.
- **Access profile, in the menu of a member, now says that department, region, team and manager are for reference.** The screen said they controlled access, and they never did. What a member sees comes from the role and the org chart.

### Fixed

- **The job editor marks the last step when you reach the end of the form.** On tall screens it could stay on the step before, and the bottom bar kept showing **Continue** instead of **Publish** or **Save**.
- **The top bar and the account menu show your own role.** Anyone with a custom role, or with Coordinator, Sourcer, Interviewer or Viewer, read that they were a Recruiter, and TryJobs AI was told the same. Only the name was wrong: permissions were always the ones of the right role. Invitation pages now show a custom role by its name too, instead of its internal key.
- **Changing the roles of members is now written to the audit log**, one entry for each member (`member.role_changed`). Changes made from the members list left no record.
- Long titles in side panels no longer run under the close button.

## [0.14.0] - 2026-12-28

This release erases the personal data that stayed behind when a candidate was permanently deleted or anonymized, keeps the jobs on your site when the person who created its API key leaves the company, and fixes the REST API for tasks and webhooks. Text is easier to read, screen readers name more controls, and the Design System has animations, tools and components you can install in another project. One database migration (`0187`) runs automatically on start. It changes no table: it finishes erasing people who were deleted or anonymized before. Permissions do not change. **Before updating**, take a backup (`tryjobs backup`) and decide how long to keep webhook delivery history: anything older than 90 days is deleted unless you set the new variable (under Changed). **After updating**, revoke the publishable API keys you no longer want, because those of people who left the company work again (under Changed). Also check the tasks an integration changed through the API, and copy the example application form again if your site uses it (both under Fixed).

### Added

- **The Design System now covers animation, has tools, and can install its components in another project.** It is still at `/design-system` on your address. New there:
  - **Movimento:** ready-made animations with live examples, such as a list that reorders, a panel that opens and a button that shows progress. All of them respect the reduced motion setting of the device.
  - **Ferramentas:** a motion lab, a contrast checker, a generator that turns a brand color into light and dark theme values, and an icon search.
  - **Instalar componentes:** a catalog that copies a component, with everything it needs, into another React and Tailwind project with one command. The catalog is served from your own address, so the other project has to be able to reach it.
  - Ten new components, such as steps, timeline, pagination and slider, and pages for most TryJobs components that had none.

### Changed

- **Publishable API keys keep working when the person who created them leaves the company.** Until now the jobs widget and the application form on your site stopped with them. Secret keys still stop, because they act for that person. After you update, publishable keys that had stopped for this reason **work again**: revoke the ones you no longer want in **Settings → Developers**.
- **Webhook delivery history is now kept for 90 days.** It used to be kept forever, with the candidate data each delivery carries. After you update, deliveries older than that are deleted. To keep them longer, set `WEBHOOK_DELIVERY_RETENTION_DAYS` (30 to 730) **before updating**. Slack deliveries already worked this way.
- **Permanent deletion also removes the inbox conversations with the person's email address that nobody linked to a candidate**, except those of people on your team. An automation still waiting on the person stops, and daily brief emails already sent leave the delivery list, because they can name anyone.

### Fixed

- **Updating a task through the REST API no longer erases what you did not send.** `PATCH /api/v1/tasks/{id}` with only a new title also set the status back to pending and the priority back to medium, which reopened completed tasks. If an integration updates tasks, check the ones it changed.
- **Permanently deleting a candidate, or anonymizing one at the end of the retention period, now erases everything that says who they were.** Deletion left names in notifications, emails, the history of automations and signature requests, and failed for someone who had signed a document inside TryJobs. Anonymization also left the copy of the profile kept with each application, the cover letter, notes, messages, tasks and interview details. The numbers your reports need stay after an anonymization, without the name. See [what is erased and what stays](https://docs.tryjobs.dev/security/privacy#what-is-erased-and-what-stays).
- **The copies integrations kept of that candidate are erased too.** Names, emails and phone numbers stayed in the API responses stored for requests with an `Idempotency-Key` and, after anonymization, in webhook and Slack deliveries. Stored API responses are now deleted after 24 hours too, as intended; they never were. Copies left by candidates deleted before this version go away within those limits, 24 hours and 90 days. See [Privacy and data retention](https://docs.tryjobs.dev/security/privacy).
- **People deleted or anonymized before this version are cleaned up too**, by a database migration that only changes data (`0187`) and by the scheduler, up to 25 people a minute. There is nothing to do, and it happens even if you have turned automatic retention off since. Two things can stay, because no record says whose they were any more: the history of documents someone deleted by hand before this version, and photos left in file storage.
- **A released legal hold no longer blocks deletion.** Once a document had been under one, it could not be deleted, and its candidate could not be erased or anonymized, even after the release.
- **Webhook deliveries TryJobs gave up on now show as failed.** **Settings → Developers** left them out of the count of failures and showed the endpoint as active, and the API's `dead_letter` filter did not find them. Those from earlier versions show up as well. TryJobs also makes the last retry it promised, 24 hours after the previous one; it used to stop after about 8 and a half hours.
- **The jobs widget no longer says “No open roles right now.” when it cannot load the jobs**, for example because its key expired or was revoked. Visitors read that the jobs could not be loaded, in the language of your page, and the browser console shows the reason. **Settings → Developers** now shows which keys expired and which secret keys stopped because their creator left, and no longer suggests an expired one for the widget.
- **The example application form in Settings → Developers works with a job's default settings.** Applications sent through it were refused when the job required a résumé or the workspace had legal pages, and the applicant saw no error. The new example uploads the résumé, asks for the consent and shows each error on its field. **If you use the earlier example on your site, copy it again.**
- **Text that was too pale is easier to read.** Example text in fields, empty values, error and warning messages, status labels, the red button and the initials shown when a person has no photo now reach the contrast the accessibility guidelines ask for (WCAG AA, 4.5 to 1) in both themes. The red, orange, olive and light gray of TryJobs are slightly darker in the light theme, and the red slightly lighter in the dark one. Your brand color does not change.
- **Screen readers now say the name of more controls:** the filters above lists, the text editor in jobs, templates, messages and legal pages, and the country button of the phone field, which also says which country is chosen. Uploading a document takes one Tab stop instead of two.
- **In the application form, the Phone label belongs to the number.** Clicking it opened the list of countries, and screen readers did not announce the number field as Phone.
- Design System: `tryjobs.tailwind.css` was missing names that TryJobs components use, so a component copied to another project lost part of its look. The monospaced font did not load, and on a phone some examples and tables were cut off.

## [0.13.1] - 2026-12-24

This release updates Next.js, the framework TryJobs runs on, to fix security problems its maintainers published. TryJobs 0.13.0 and earlier run on an affected version. **Update as soon as you can.** There is no database migration, and no setting or permission changes.

### Fixed

- Counts of 1,000 or more on the job list and on a job's page are written the way your language does, such as 1.234 in Portuguese. They always used the English format, 1,234.

### Security

- **Next.js, the framework TryJobs runs on, is updated to 16.5.3.** It includes the fixes for eight advisories its maintainers published on 2026-12-15, five of them high severity ([list](https://github.com/vercel/next.js/releases/tag/v16.5.2)).
- The image resizing address that comes with Next.js (`/_next/image`), which TryJobs does not use, is closed. Logos, photos and banners are not affected.
- Links that TryJobs AI shows as pages of TryJobs, and links in automation alerts, can only point to TryJobs itself. Other links in an answer still open in a new tab.

## [0.13.0] - 2026-12-23

This release makes Portuguese the native language of the text TryJobs stores, starts the org chart from the top of the company, and shows which job site brought each application. It also fixes text and controls that were cut off on a laptop or a phone. **Before updating, check three things:** a job that already asks the voluntary self-identification questions may change to the Brazilian ones (under Added); an integration that compares stage names should compare their `kind`, and a script that reads the exported candidate list needs its new column names (both under Changed). Two additive database migrations (`0185` and `0186`) run automatically on start.

### Added

- **Job pages can have their own banner.** Upload it under **Settings → Company & brand → Brand & links → Job page banner** (wide, about 1920×480). It fills the top of every job page and application form on the Playful career template. Without it, job pages keep showing the career page's banner. One additive database migration (`0185`) runs automatically on start.
- **Design System in the account menu, under Documentation.** It opens `/design-system` on your own address: the colors, type, spacing, icons and motion TryJobs uses, its components with live examples in light and dark, and rules for screens and states. It also offers the design tokens as CSS, Tailwind, SCSS and JSON files, and the whole guide as one Markdown file, to give another system the same look. The site is in Portuguese, is part of the container image, opens without signing in and shows no workspace data.
- **The org chart starts from the top of the company, level by level.** Instead of an alphabetical list, it shows the presidency first, then directors, general managers, distribution centers, district managers, regional managers and so on, each level with how many people it has and a page that lists them all. These levels are a suggestion based on common job titles in Portuguese. Whoever holds **Manage org chart tags and levels** (the new name of **Manage people tags**) changes their order, names and job titles in the new **Levels** tab. If none of the suggested levels fits your job titles, the chart opens as before until you set your own. Teams with no manager above them, often a gap in the HR data, now have their own section. One additive database migration (`0186`) runs automatically on start.
- **Brazilian questions in voluntary self-identification.** **Settings → Hiring** now offers **Brazil** next to the United States, the United Kingdom and Canada: race or color with the question and the five categories of the 2022 Census (IBGE), disability with the definition in the Brazilian Inclusion Law, and gender. Each topic of any ready-made set can now be switched off, for example to ask only about gender and disability. **If your career site is in Portuguese and you never chose a set, Brazil's is now the starting one**, so a job that already asks these questions changes from the American set to the Brazilian one. A set you saved does not change.
- **See which job site brought each application.** On the candidate's page, **Arrived through** now says, below the source, whether the application came through an integration (the site's feed, a link you posted by hand, an application made on the site, or Google for Jobs), through another tracked link, or through an untracked link on the site. The link's campaign shows there too. The list of candidates has a **Source** column, and each page under **Settings → Integrations → Job sites** says how many applications that site brought in the last 90 days. To tell them apart, links in feeds and the ones you copy for a site now also carry `utm_medium=job_feed` or `utm_medium=job_post`. Applications a feed brought before this version show **Another tracked link**.

### Changed

- **The Portuguese starting texts of the hiring notices follow Brazilian law** (LGPD, the Brazilian Inclusion Law, and the laws against discrimination in hiring and on equal pay) instead of translating the American ones. Notices you already wrote do not change.
- **A person's page on the org chart fits on one screen.** The managers above them are a short list and their team is beside them, highest level first. Every card now names the branch someone works in, so two store managers can be told apart.
- **New jobs start with stage names in Portuguese:** Candidatura, Triagem, Entrevista, Proposta, Contratado and Reprovado. So do the default rejection reasons, the sample data and automations nobody named. Nothing already stored is rewritten. Jobs created before this version keep the English names in the database, and TryJobs treats both as the same name: every screen shows them in the reader's language, and filters, automations and reports cover old and new jobs together. Names you typed yourself never change. **If an integration compares stage names from the REST API, webhooks or MCP, compare the stage's `kind` instead** (`toStageKind` in webhooks).
- **The candidate list exports in your language.** The CSV file's headers, stages, statuses and sources now follow the language of whoever exports it, and so does the import template. If a script reads that file, update the column names it expects.
- **The Portuguese interface uses one word for each thing:** *Reprovar*, *Proposta*, *Candidatura*, *Funil*, *Espaço de trabalho* and, on candidates, *Etiqueta*, instead of switching between these and *Rejeitar*, *Oferta*, *Inscrição*, *Pipeline*, *Workspace* and *Tag*. Messages about a person no longer assume they are a man.
- The consent kept with an application now records its text in the language the candidate read, instead of always in English.
- A candidate created from an email in the inbox takes the name in the address (*maria.souza@…* becomes Maria Souza), and one anonymized at the end of the retention period is called *Candidato anonimizado* instead of *Redacted Candidate*.

### Fixed

- **English text left in other languages is now translated:** stage names in the inbox, on the job page, in emails and in chat messages; notification titles and dates; automation summaries, history and error messages; and the cards TryJobs AI asks you to confirm.
- **Stage colors are visible in the dark theme.** They were almost white there, in the stage editor, the board and the reports. The color you chose for a stage is unchanged. The Indeed, Monster and XING logos can be seen there now too.
- **Text and controls no longer get cut off or overlap on smaller screens**, such as a 1366×768 laptop or a phone: the filters in the inbox and the pipeline, the job editor's sections and salary fields, selectors, report cards, the lists on the home page and names on the org chart. Long names, job titles, email subjects and addresses wrap instead of ending in “…” on the board, the list of candidates, a candidate's details, the job list, the hiring team, an open conversation, notifications, tasks and the candidate portal. Menus and side panels no longer run past the edge. Page titles no longer show through the bar at the top when you scroll, side panels no longer have two scroll bars, and scroll bars are thinner on Windows.
- **Sign out is always in sight in the account menu.** On a 1366×768 laptop at 100% zoom it was cut off at the bottom of the screen and could not be reached. The menu is shorter now and fits: it lists your workspaces only when you have more than one, and the GitHub link sits with the other help links.
- Keyboard shortcuts show Ctrl on Windows and Linux instead of the Mac symbols.
- Fully remote jobs that name no city now go to Indeed as `Remote`, as its guide asks. They went out with a blank city, and "LATAM" in a location such as "Remote, LATAM" was sent as a state, so Indeed could leave them out of its free results. **Settings → Integrations → Indeed** now also lists the open jobs whose city, state or country is missing, with the fields to fill in. In every feed, a location such as "Home office" or "Remote - Brazil" is no longer sent as a city. The feed address does not change. See [Job sites](https://docs.tryjobs.dev/integrations/job-feeds).
- On the Playful career template, job pages and application forms now show the banner and the logo at the same size as the career page. The banner was shorter there, which cut off its top and bottom, the logo sat small inside a white square, and the link back to the career page covered part of the image. That link is now next to the logo.
- Applications keep the job site they came from when the candidate opens another job, goes back to the list of jobs, or signs in to the candidate portal before applying. They used to be recorded as **Career page** or **Candidate portal**.
- Applications from Google for Jobs are now recorded with the source **Google**, not "Google jobs apply".
- Remote jobs now tell Google for Jobs which countries they accept applicants from in the format Google's guide asks for. The country was in a different field, so a remote job could be left out of Google's results. A remote job with no eligible countries is published with its own **Country code for search**, because Google needs at least one.
- **Copy link** on a job page copies the job's address without the tracking of the link it was opened from, so the people it is shared with are not counted under the wrong site.
- The **Source** filter on the list of candidates shows each source's name, such as "Career page", instead of the value stored in the database.

### Security

- `domutils`, a library the HTML parsers in TryJobs depend on, is updated to 4.1.2. This fixes six advisories published on 2026-12-22, two of them high severity (CVE-2026-145164 and CVE-2026-145165), in which a crafted HTML document or feed could exhaust CPU, memory or the call stack. TryJobs does not call the affected functions, but the vulnerable versions were part of the application. **What to do:** update to this version; nothing else changes.

## [0.12.0] - 2026-12-22

This release turns the org chart into a tool for managers: each one sees their own team, tags people and opens a confidential replacement from it. Confidential jobs are new and open only to the people involved. **Before updating, read the first two items under Changed:** members with limited job access see less of the org chart, and some head office managers reach fewer jobs. One additive database migration (`0184`) runs automatically on start.

### Added

- **Confidential jobs, and confidential replacements from the org chart.** Open a person on the org chart and select **Open confidential replacement**: TryJobs creates a draft job with their job title in their unit, marked confidential, with you and the person you report to on its hiring team. A confidential job is opened only by its hiring team and by roles with the new **View confidential jobs** permission (Owner and Admin by default), not by access to every job, a unit, a department or a region. The person being replaced never sees it, whatever their role, and the permission does not open it to their colleagues. It is left off the career page, the candidate portal's list, the sitemap, the job feeds and job sites, its public page has an address that cannot be guessed and is hidden from search engines, and it sends no webhooks or chat notifications and starts no automation. Any job can be made confidential, or have it lifted, from its overview. The REST API returns `confidential` on jobs to secret keys.
- **People tags on the org chart.** Whoever holds the new **Manage people tags** permission defines the tags (for example "Potential leader" or "In development") in the org chart's **Tags** tab. Members with **Tag people** set them on the people who report to them, and filter the chart by tag. A tag is seen only by the people above the person who carries it and by roles with access to every job: the person never sees their own.

### Changed

- **A role limited to some jobs now sees only its own part of the org chart.** A member whose role is limited to assigned jobs, to their own unit, or to some departments or regions sees the people who report to them and the branches they lead, instead of the whole chart. Roles with access to every job see the whole chart, as before. A limited member who is not linked to a person on the chart sees nothing until an administrator links them.
- **"Own unit" follows who leads the branch.** With **Assigned jobs and own unit**, a member reaches a whole branch when more than half of its active people report to them. Otherwise they reach the units their own team sits in. Store and regional managers are unaffected; a manager at head office no longer sees every job of head office. If someone loses access they need, check who reports to them in the HR system, or add them to the job's hiring team.
- **The org chart has its own permission, View the org chart.** It used to open with **View members & invitations**. Every role that had that permission keeps the chart, so nobody loses access on upgrade; to take the chart from a role, untick the new permission. If you edit a role on an older version from 23 December 2026 (UTC) on and update later, open that role after updating and check this permission.
- One additive database migration (`0184`) runs automatically on start.

### Fixed

- The role editor now shows the permissions a custom role holds today, including the ones older roles keep from before a permission was split. Saving such a role no longer drops a permission nobody chose to remove.
- Docker builds now release Webpack memory before type checking to reduce peak usage on Linux. If your builder cannot launch a worker, pass `--build-arg TRYJOBS_DISABLE_WEBPACK_BUILD_WORKER=1`.
- PDF previews and document signing now work in Firefox 142.0.1 on Linux.
- On local development networks without HTTPS, the candidate list opens even when the browser lacks `crypto.randomUUID`. Copying portal links, signing links and recovery codes also works without the Clipboard API.

## [0.11.0] - 2026-12-21

This release adds an org chart loaded from a file exported from your HR system, and lets a role limit job access to the member's own unit. The candidate portal's sign-in page can now have its own image and its own tags. Nothing changes for existing roles or sign-in pages until you set these up. Four additive database migrations (`0180` to `0183`) run automatically on start.

### Added

- **Org chart.** Under **People → Org chart**, load your company's units and reporting lines from a JSON file exported from your HR system, then browse who reports to whom and how many people each unit has, and search people and units by name or code. A new load updates the chart in place and marks whoever left as inactive. Importing needs **Change member roles**. Two additive database migrations (`0181`, `0182`) run automatically on start.
- **Roles can be limited to the member's own unit.** A role's job access has a third level, **Assigned jobs and own unit**: the member sees the jobs placed in their own branch of the org chart and in the branches of the people who report to them, plus the jobs they are assigned to. It takes three steps: set the role, link each member to their person on the org chart, and place each job in a unit from its overview. Existing roles are unchanged.
- **The candidate portal's sign-in page can have its own image.** Upload it under **Settings → Company & brand → Brand & links → Candidate portal image** (upright, about 1200×1500). Until now the page reused the default banner, which is wide and was cut off in the upright panel. Workspaces without the new image keep the default banner there, as before. One additive database migration (`0183`) runs automatically on start.
- **Tags on the candidate portal's sign-in page can be edited or turned off.** Under **Settings → Candidate portal → Portal options**, write up to six tags of your own or switch them off. With none written they stay as before: the departments of your open jobs. One additive database migration (`0180`) runs automatically on start.

### Fixed

- A career site on the Playful template with no open jobs now says "No open positions right now." instead of "No open positions match these filters."
- In Portuguese, the examples inside empty fields are Brazilian: a state and city in the job form, a salary in BRL per month in email template previews, Brazilian documents, names and addresses, and job titles such as *Vendedor(a)* instead of software roles.

## [0.10.0] - 2026-12-18

This release lets candidates create their own portal account by confirming their email address, and takes applications made on Indeed and Talent.com without the candidate leaving those sites. All of it is off until you turn it on. It also brings the Indeed and Talent.com feeds in line with what those sites ask for, and ships the image with a patched BusyBox. One additive database migration (`0179`) runs automatically on start; take a backup first (`tryjobs backup`).

### Added

- **Candidates can create their own portal account.** A new option, **Account creation (email)**, in **Settings → Candidate portal** adds a **Create an account** link to the portal sign-in page. The candidate enters an email address, receives a confirmation link that works once and expires in one hour, then chooses a name and password; the candidate record is created only at that last step. Someone who already applied with that address keeps their record and only sets a password. The sign-in page answers the same way for every address, so it cannot be used to find out who has applied, and a candidate you removed cannot register again. The option is off after updating and needs password sign-in and outgoing email. The texts are in English and Portuguese; Spanish, German, French and Dutch show them in English until they are translated. This option needs no database migration. **What to do:** turn it on if you want people to register before applying to a job.
- **Indeed Apply and Talent Apply.** Candidates can apply without leaving Indeed or Talent.com, and each application arrives in TryJobs with the resume, the answers to the job's questions and that site as its source. Both are off until you turn them on under **Settings → Integrations**, on the Indeed and Talent.com pages. Indeed Apply needs the API token and secret Indeed gives you after you sign its developer agreement; the secret is stored encrypted, and TryJobs refuses any application that Indeed did not sign with it. Candidates read your privacy text on the site, and tick your consent text when the workspace has legal pages. A job that requires an address, a photo, a headline, education, experience or a profile link keeps sending candidates to your career page. Talent.com does not sign what it sends, so those applications follow the limits of your public form but skip its CAPTCHA. TryJobs does not report hiring decisions back to Indeed, and Indeed reviews each integration before approving it. See [Job sites](https://docs.tryjobs.dev/integrations/job-feeds). **Database:** one migration adds five columns to `job_board_settings`.

### Changed

- **The Indeed feed follows Indeed's guide for recruiting systems.** It now names TryJobs as the publisher and your company as the source, sends the date of the job's last change, and keeps only the formatting Indeed supports in a description: numbered lists become bullets, italics become emphasis, and links and underlines keep their text. The feed address does not change.
- **The Talent.com feed names its publisher and sends a category.** A job's department or sector is sent only when it is one of the categories Talent.com reads, such as Sales, IT or Logistics; common Portuguese and Spanish names are recognised.

### Security

- The container image now ships the patched BusyBox (1.38.0-r12 or later), which fixes CVE-2026-124747, a heap buffer overflow in BusyBox `wget`. TryJobs does not call `wget`, but the vulnerable package was inside the image. The image now also applies the security fixes Alpine has already published each time it is built, without waiting for a new Node.js base image. **What to do:** update to this version; nothing else changes.

## [0.9.1] - 2026-12-17

This release finishes the switch to Portuguese on career sites: changing the site's language now changes the template's own headings and buttons too. There is no database migration. If you are updating from 0.8.0 or earlier, read the notes for 0.9.0 first: that release changes the default language, currency, pay period and time zone.

### Fixed

- Changing the career site's language under **Template → Language** now also changes the headings, button labels and sample text that came with the template, such as "Open positions". Before, they stayed in the old language until you rewrote each one. Text you wrote or edited is never changed. **What to do:** updating does not change the language of a career site you already published. If nobody picked one before 0.9.0, publishing saved English; pick the right language there and publish again.

## [0.9.0] - 2026-12-17

This release makes TryJobs a Brazilian Portuguese product out of the box: the language it opens in, the currency, pay period and time zone it starts with, and a built-in candidate score that reads Brazilian resumes. There is no database migration.

**Changes what existing installations show:** anyone who never picked a language now sees TryJobs and receives its emails in Portuguese, and a workspace that never chose a time zone moves from UTC to America/Sao_Paulo. Choices already saved are kept. If your team or your candidates are not in Brazil, check three things after updating: the time zone in **Settings → Company & brand**, the career site's language under **Template → Language**, and each person's own language in their account.

### Changed

- **TryJobs now opens in Brazilian Portuguese.** The app, the candidate portal, emails, background notifications and career sites that never chose a language use Portuguese until someone picks another one; before, they followed the browser and then fell back to English. The browser's language is no longer used. People who already picked a language keep it, English and the other languages stay in the language menu, and a career site keeps the language chosen under **Template → Language**. Members and candidates with no saved email language now receive email in Portuguese. For API clients: the public application endpoint no longer reads `Accept-Language`; a candidate's first email uses the career site's language unless you send `locale`. Messages that the REST API and the MCP server already translated now default to Portuguese too, so rely on error codes rather than message text. No database migration is needed.
- **More of the product is translated.** These were in English whatever language you used: permissions, role names and descriptions in **Members & roles**, the integrations catalogue, default rejection reasons, error messages from the server, the delivery log and automation runs, signature emails and the completion certificate, scheduled report emails, Slack, Discord, Telegram and Outlook notifications, the unsubscribe page, automation templates and the default stage names in emails, search, the review queue and automations. The new text is in Portuguese; Spanish, German, French and Dutch still show it in English until it is translated. Rejection reasons and stages you renamed are shown as you wrote them.
- **The built-in candidate score understands Brazilian Portuguese.** Without an AI provider, TryJobs read headings, dates and degrees only in English and Spanish, so a Portuguese resume could lose its whole work history and score lower than it should. It now reads resumes as they are written in Brazil: *Empresa / Cargo / Período* fields, employer, title and dates on separate lines, dates such as *03/18 a 05/21* or *até o momento*, *ensino médio* to *doutorado*, and stated experience such as *6 meses de experiência*. An unfinished course (*cursando*, *superior incompleto*) does not count as a finished one, "no Excel" is no longer taken for a denial, and *Salvador/BA* is no longer taken for a degree. The minimum experience, education and level of a job, and which skills are required or only desirable, are read in Portuguese too, and job titles such as *Vendedor*, *Operador de caixa*, *Estoquista*, *Auxiliar administrativo* and *Desenvolvedor* are recognized. English and Spanish resumes are read as before. Scores saved by the earlier version stay until you use **Regenerate** on the candidate, or score the job's candidates again from its ranking, where they now count as out of date.
- The summary, strengths, gaps and evidence of the built-in score are shown in the reader's language, including scores that were already saved. The API, the MCP tools and data exports still return them in English.
- **Brazilian defaults.** New jobs and offers start in BRL with pay **per month** instead of per year, and a workspace that never chose a time zone uses America/Sao_Paulo instead of UTC for reports, job closing dates, offer deadlines, the update window and interview invitations with no zone of their own. Saved currencies, pay periods and time zones do not change, including UTC when someone chose it. A salary saved without a currency is shown in BRL instead of USD. **What to do:** if your workspace is not in Brazil and never chose a time zone, set it in **Settings → Company & brand**.
- The application form reads Brazilian education levels (*ensino médio*, *técnico*, *graduação*, *pós-graduação*, *mestrado*, *doutorado*) and years of experience from a resume. For Portuguese resumes, years of experience are counted from the jobs listed, not from the candidate's age or school years.
- **Documentation** in the account menu now opens `/documentacao` on your own address. It forwards to https://docs.tryjobs.dev unless your reverse proxy serves the documentation at that path.

### Fixed

- The privacy notice and consent text on the application form are shown, and recorded as proof of consent, in the language of the form instead of always in English. A workspace's own checkbox text is unchanged.

## [0.8.0] - 2026-12-17

This release sets up each job site on its own, from LinkedIn and Indeed to InfoJobs and Catho, with the feed format or the ready-to-paste post each one takes. It also fixes uploaded logos that were saved but never appeared, and the crop of profile photos. One additive database migration (`0178`) runs automatically on start; take a backup first (`tryjobs backup`). Feed addresses you already sent to job sites keep working.

### Added

- **Job sites, one by one.** **Settings → Integrations** now opens with **Job sites**: LinkedIn, InfoJobs, Indeed, Catho, Google for Jobs, Jooble, Adzuna, Talent.com, Careerjet, Jobrapido, Jobted, trampos, Riovagas, Symplicity and YDUQS, each with its logo, its own settings and how that site takes jobs. Sites that read XML get their own feed address (`/feeds/indeed.xml`, `/feeds/jooble.xml`…), turned on separately, with applications attributed to the site, and the page shows when the site last read it, so "on" is not mistaken for "published". Indeed, Jooble and Talent.com feeds follow the format each one documents. Sites that publish no way in for other systems, such as InfoJobs and Catho, list your open jobs with text and a tracked link ready to paste. TryJobs has no agreement with these sites: most must accept your company first. Migration `0178_job_board_settings` adds one table and runs automatically on start.

### Changed

- **Settings → Integrations → Job feeds** is now **Other job sites**: the feed at `/feeds/jobs.xml`, for sites that aren't listed on their own. It keeps its address, format and `?source=`, so feeds you already sent keep working. LinkedIn moved to its own page and keeps its address, company ID, contact email and on/off state from 0.7.0.

### Fixed

- Uploaded logos and images show up whatever their file name says. A WebP or JPEG saved as `.png`, a `.jfif` photo or an SVG exported from Illustrator uploaded and reported "saved", but with local storage the image then answered `404` and nothing appeared. The type is now read from the file itself, both on upload and when serving `/uploads`, so images already uploaded this way appear without uploading them again. A file that is not a PNG, JPG, SVG or WEBP is refused with a message instead of being saved. Files that are not images are still never served from `/uploads`.
- **Settings → Company & brand** shows the accepted logo formats and size and has visible upload, replace and remove buttons. The sidebar logo fields no longer cut off their text or cover the logo, preview each logo on its own light or dark background, and adapt to narrow screens. On phones, a wide logo in the header no longer pushes the account menu off screen.
- **Adjust photo** saves exactly the area inside the circle; portrait photos were cropped in a different place than shown. The photo always fills the circle, the dialog fits short and narrow screens with its controls in view, and transparent images get a white background instead of black.

## [0.7.0] - 2026-12-16

This release adds job requisitions with approval, custom fields on candidates and jobs, XML job feeds for Indeed, LinkedIn and job aggregators, candidate imports you review before anything is written, a migration from Pandapé, and a brief of what needs you on Home. Six additive database migrations (`0172` to `0177`) run automatically on start; take a backup first (`tryjobs backup`). If you run your own scheduler, add `POST /api/cron/candidate-imports` (every minute) and `POST /api/cron/brief-digests` (every 15 minutes). The CLI is `@tryjobs/cli` 0.9.0.

**Breaking for deployments created with an earlier name:** environment variables, the container image, the CLI package and the webhook signature header now use TryJobs names. Update them before you upgrade. See Changed.

### Added

- **Pandapé migration.** Move a Pandapé account to TryJobs in two steps. From **Settings → Integrations → Pandapé**, list your Pandapé processes with the API client ID and secret (used for that request only, never stored), pick the ones to bring over, confirm what each Pandapé stage means (entry, screening, interview, offer, hired, rejected or another step) and TryJobs creates one job per process with those stages: open processes as drafts to review, ended ones closed. Running it again skips processes already imported. Then import candidates from Pandapé's monthly export (**Candidates → Import → Pandapé**, `.csv` in Pandapé's UTF-16 encoding or `.xlsx`, up to 20,000 rows): each candidate applies to the job made from their Pandapé process with the original application date and source (Infojobs, Indeed, LinkedIn…), in its first stage since the export has no stage column, and candidates without an imported process go to the talent pool or a job you choose. Education, work history and languages are read; CPF, birth date and sex are only imported into custom fields you map. Duplicates across files are merged like in any import. Pandapé's API allows 1,000 requests every 5 minutes. Adds database migration `0177_pandape_import`.
- Candidate imports also accept Excel (`.xlsx`) files and recognize Portuguese column names (*Nome*, *Sobrenome*, *E-mail*, *Celular*, *Cidade*…).
- **Saved report views and task queues.** **Reports** and **Tasks** now have the same **Views** menu as Candidates and the pipeline. On Reports, a view keeps the period and the sort of the source table, which is now also part of the page address. On Tasks, a view is a task queue: assignee, priority, status and due date. Views are private to each person, up to 25 per screen, and need the same permission as the page (`reports:read` or `tasks:read`). No database migration is needed.
- **Candidate imports: review, merge duplicates, resume.** Every import, from a CSV file or from Greenhouse, Workable, Ashby, Lever or JOIN, is now staged and shown for review before anything is written. The review compares each row with your existing candidates using the same rule as the duplicate alert: a row with the same email, phone number, LinkedIn or GitHub profile as a candidate is **merged** into that candidate (filling in what the profile is missing and combining skills) instead of creating a duplicate, a row with only the same name is flagged as a possible duplicate, and rows with problems (missing name, invalid email, repeated email, a candidate in the trash or outside your access) are skipped. You can change the action for any row or group, and choose **Update existing profiles** to let imported values replace a profile's own. After you confirm, rows are written in batches with a checkpoint: you can close the panel, the import continues in the background and resumes after a server restart, and you get a notification when it ends. **Import candidates** lists your unfinished imports to review, follow, stop or discard. The staged rows are deleted when an import ends, imports never started are discarded after 7 days, and ATS credentials are still never stored. Anyone with `candidates:edit` on the job can import, as before; the docs said owners and admins only. This adds the `candidate_imports` and `candidate_import_rows` tables (migration `0172`, run automatically on start) and a scheduler job, `candidate-imports`, every minute; operators with a custom scheduler should add `POST /api/cron/candidate-imports` (it works for up to 60 seconds).
- **Proactive briefs.** **For you today** on Home now lists what needs you, in three groups: **Stalled** (your applications past their stage's time limit, and applications nobody owns on your team's jobs), **Missing feedback** (overdue feedback you owe, and feedback teammates owe on your candidates) and **Follow-ups** (tasks overdue or due today, candidate replies waiting for you, interviews that ended without an outcome, offers expiring within 48 hours or expired in the last week). The brief is built by fixed rules from records you can open, within your permissions and job scope, and works without AI. Each item can suggest one next step: add a follow-up task, assign the application to you, remind a teammate about overdue feedback (at most once a day, three times for interview feedback), extend an offer's respond-by date, or open the screen where you act. Steps that change something show what will happen and write nothing until you confirm; they are checked and audited like the assistant's actions, which can now propose the same three new actions. The brief never suggests moving, rejecting or hiring a candidate, or deciding an offer. Dismissed items stay hidden until their facts change. With AI configured, a short summary in your language opens the brief; the model gets only item types, job titles, stage names and counts (never names), sentences that state anything not in the brief are dropped, and the summary is reused for the day while the brief is unchanged. Admins can turn briefs off in **Settings → AI**; each person can turn on **Daily brief email** in their account (off by default) to get it between 08:00 and 11:00 in their time zone when there is something in it. The MCP tool `reports_my_brief` and `GET /api/v1/me/brief` (secret key with `candidates:read`; each part needs the key scope that reads it) return the same brief. This adds the `member_briefs` and `brief_dismissals` tables and the `workspace_settings.proactive_briefs_enabled` column (migration `0173`, run automatically on start) and a scheduler job, `brief-digests`, every 15 minutes; operators with a custom scheduler should add `POST /api/cron/brief-digests`.
- **Custom fields on candidates and jobs.** Admins define the workspace's own fields in **Settings → Hiring → Custom fields**: short or long text, number, date, single or multiple choice, yes/no or link, each with a label, an optional help text and a key that integrations use (fixed once the field exists). Fields can be required (enforced when the team saves a record in the dashboard, the API or MCP; never on the application form, and not for imports), reordered, and archived, which hides them from forms while keeping the stored values readable. Candidate fields appear in **Add candidate** and **Edit candidate**, on the candidate profile, in the candidate CSV export, in the CSV import mapping (with automatic mapping of matching headers and the same merge rules as other fields) and in the candidate's data export; anonymization clears them, and merging duplicates keeps the survivor's values and adds the ones only the duplicate had. Job fields get their own step in the job editor, show on the job overview and are copied when a job is duplicated. Job fields are internal unless an admin turns on **Show on the career page**: only those reach the job page (under **Details**), the public jobs API, the embed widget and publishable API keys, which now receive an explicit list of fields instead of everything except internal ones. The REST API returns `customFields` on candidates and jobs, accepts it on create and update (on update only the keys sent change, `null` clears) and lists the definitions at `GET /api/v1/custom-fields`; MCP adds `candidates_list_custom_fields` and `jobs_list_custom_fields` and reads and writes values through the candidate and job tools. Webhook payloads for candidates and jobs include `customFields`. This adds the `custom_field_definitions` table and a `custom_fields` column on `candidates` and `jobs` (migration `0174`, run automatically on start; both columns default to an empty object).
- **Job requisitions.** **Hiring → Requisitions** lets anyone with the new **Request headcount** permission ask for a role (title, department, location, openings, pay, target start date, reason and justification) and send it to a named approver, who approves it or rejects it with a reason. A rejected requisition can be changed and sent again, the requester can withdraw it or change the approver, and each requisition keeps its full approval history (who asked, who decided, when and why), also in the audit log. An approved requisition becomes a draft job with **Create job**, the job links back to it, and the requisition turns **Filled** when that job closes as filled. Requests waiting on you show on Home with job and offer approvals. **Settings → Hiring → Require an approved requisition to publish a job** (off by default) stops a job from being published for the first time unless it came from an approved requisition, from the dashboard, job approvals, the REST API and MCP; jobs already published can still be reopened. New permissions `requisitions:view`, `requisitions:request` and `requisitions:approve`: built-in roles get defaults (Recruiter and Hiring manager view and request, Coordinator, Sourcer and Viewer view, only Owner and Admin approve), including built-in roles you tuned before this release; custom roles of your own get none until you grant them in **Settings → Members & roles**. Also available through the REST API (`/api/v1/requisitions`, scopes `requisitions:read`, `requisitions:write`, `requisitions:approve`), the webhooks `requisition.created`, `requisition.submitted`, `requisition.approved`, `requisition.rejected` and `requisition.cancelled`, and the MCP tools `requisitions_*`. Migration `0175_job_requisitions` adds two tables, a `jobs.requisition_id` column and the workspace setting; it runs automatically on start.
- **XML job feeds for Indeed, LinkedIn and job aggregators.** **Settings → Integrations → Job feeds** publishes your open jobs as two public feeds: `/feeds/jobs.xml` in the Indeed format that Indeed and most job aggregators (Jooble, Adzuna, Talent.com, Careerjet, Jobrapido…) read, and `/feeds/linkedin.xml` in LinkedIn's job XML format (workspaces other than the one at the site root use `/board/<slug>/feeds/…`). Feeds are **off by default** and answer `404` until an admin turns them on. They list the same jobs as the career page (open, published, not expired) and only what the job page already shows; **Include in job feeds** in the job editor keeps a job off them, and the settings page shows which jobs each feed leaves out and why (LinkedIn needs a description of at least 100 characters and a city and country). Job links carry `utm_source=linkedin` in the LinkedIn feed, and the Indeed-format feed takes `?source=<site>` so each aggregator's applicants are attributed to it; Jooble, Adzuna, Talent.com, Careerjet, Jobrapido, Jobted and Catho are now recognised sources. An optional contact email and LinkedIn company ID are included when set. Responses are cached for 15 minutes with `ETag`/`Last-Modified` and rate limited. The REST API and MCP job tools read and write `includeInJobFeeds`. Each job site decides whether and how it ingests a feed; see the job feeds documentation. Migration `0176_job_feeds` adds three `workspace_settings` columns and `jobs.include_in_job_feeds` (default true); it runs automatically on start.

### Changed

- **MIT No Attribution license.** You can now use, modify, rebrand, redistribute, or sell your own version of TryJobs without crediting the project or carrying its license notice. See [LICENSE](LICENSE).
- **TryJobs name across the product.** The application, package scopes, CLI and its commands, npm package, container image, deployment templates, environment variables, API key prefix, webhook signature header, locale cookie, docs, emails and brand assets now use TryJobs. Deployments created with an earlier name must update their environment variables and manifests to the `TRYJOBS_*` settings and `ghcr.io/llypedev/tryjobs` image, and reinstall the CLI as `@tryjobs/cli` to get the `tryjobs` command.
- **Settings → Email is now Email & messages, the one place for everything TryJobs emails.** It has four tabs: **Sending and replies** (email delivery and reply handling, as before), **Messages** (new), **Templates** and **Delivery** (the delivery log and suppressed addresses). **Messages** lists every email TryJobs sends: for the stage update, rejection, interview invitation and offer emails you pick which template replaces TryJobs's text, and for the others it shows what decides whether they go out, with the current value of the related settings (portal application status, signing and offer reminders, offer delivery, sender names, email branding, Outlook notifications) and a link to each. Email templates moved from **More → Templates** to the **Templates** tab; old `/dashboard/templates` links redirect, and the template editor keeps its address. People who can manage email templates but not edit settings, such as the built-in Recruiter role, see **Email & messages** in Settings with only its Messages and Templates tabs, and a role whose only settings permission is `templates:manage` now gets the **Settings** entry and lands on Messages. Delivery problem notifications now open the **Delivery** tab. No database migration is needed.

### Fixed

- The Next.js development server now loads filesystem configuration checks only in the Node.js runtime, avoiding an Edge compilation error.
- Application activity records now identify status changes made by workflows and include the previous and new statuses.
- Native e-signature now reports that a document was already sent when a second send arrives while signatures are pending.
- Draft offers now reject stale edits and wait for the workspace time zone before saving. Switching applications resets job-specific terms after confirming unsaved changes. Hourly pay is no longer suggested as an annual salary.
- Recruiters receive a new expiry notification when a reopened offer expires again.
- Task reminders now work through backlogs larger than 500 and include API tasks due later on the same UTC day.
- REST list cursors preserve PostgreSQL timestamp precision so records created within the same millisecond are not skipped.
- The migration verification command now runs on Windows paths and paths containing spaces.

- The sign-up page no longer fails with "Something went wrong". Since 0.6.0 it crashed for every visitor, which blocked creating the first owner account after `/setup` and joining through an invite link.
- **Remove TryJobs branding** applies again to public job pages, the application form, the Join career template and the candidate portal sign-in. These still showed "Powered by TryJobs" with the setting on.
- Home lists applications past their stage time limit again in the **No movement** card, and the approvals row opens **Offers** when only offers are waiting for approval.
- The candidate portal shows salaries in the same format as the public job page instead of rounding them to thousands, and no longer repeats "Remote" next to a remote location.
- Offers: the Job and Owner filters no longer list a raw `__all__` option, **Reissue** is offered only for applications that can still receive an offer, and asking for approval twice shows a clear message.
- The work authorization, visa sponsorship, minimum age and notice period screening templates add the question text instead of an internal key. Questions added from these templates since 0.6.0 need to be removed and added again.
- The calendar week view counts interviews "this week" instead of "this month".
- A resume or document that cannot be previewed shows a translated message instead of the internal PDF error.
- Tooltips, command palette items and menu shortcuts are back to their intended text size and colour.
- The Workable and Lever import limit message uses the same number format on every server.
- Candidate imports from Greenhouse, Workable, Ashby, Lever and JOIN record the provider as the application source (for example **Greenhouse import**) instead of "CSV import". Applications imported before this release keep "CSV import".
- An imported row whose email belongs to both a live and a trashed candidate is added to the live candidate instead of being reported as "in the trash".
- An ATS import that failed part way no longer reports only the error and hides the candidates it had already imported: every import now keeps its counts as it goes.
- A restricted role importing a row whose email belongs to a candidate outside its scope no longer adds an application to that candidate; the row is reported instead.
- Candidate imports are recorded in the audit log when they start and end, with their counts.

## [0.6.2] - 2026-12-10

This patch restores visual consistency across the recruiting dashboard and makes demo verification recoverable when it fails or stalls. Upgrading from 0.6.1 requires no new database migrations.

### Fixed

- The public demo shows an error and a retry action when browser verification fails or stalls.
- Restored consistent display-title tracking, hairline icon tiles, and quieter search fields across the dashboard. The Jobs list shows its result count once.
- Restored single-chevron selects and the original card title tracking. The candidate directory uses the softer search field and the same label sizing across desktop filters. Fresh and reseeded demo workspaces use TryJobs’s original illustrated portraits.

## [0.6.1] - 2026-12-07

This release adds plain text and JSON Resume uploads for candidates and recruiters. Upgrading from 0.6.0 requires no new database migrations.

### Added

- **Plain text and JSON Resume uploads.** Candidates and recruiters can now upload `.txt` (`text/plain`) and [JSON Resume](https://jsonresume.org/) (`.json`) files alongside PDF, DOC, and DOCX. Uploaded `.json` files are validated against the JSON Resume structure, and JSON Resume files are mapped directly into candidate autofill fields and structured profile details (summary, skills, work experience, and education).

## [0.6.0] - 2026-12-04

This release reworks the hiring flow end to end: every way of moving, rejecting, hiring, scheduling or making an offer now follows the same rules, each action is available only at the step where it makes sense, candidates can reply to every email, and offers have a full lifecycle. It adds voluntary self-identification and hiring notices (with Canadian rules), records where career site applicants come from, and lets ChatGPT connect over MCP again. The interface keeps the look of 0.5.3, with pages that use the full width of the screen and redesigned settings. Three database migrations (`0169` to `0171`) run automatically on start; take a backup first (`tryjobs backup`).

**Breaking for API and automation users:** hiring now needs an accepted offer or an explicit reason, and offers can only be created at an Offer stage. See Changed.

### Added

- **Where applicants come from.** Career site applications record their source from the link the candidate followed: `utm_source` (or `source`, `ref`, `gh_src`) in the job link, otherwise the external site they came from, such as a Google search. LinkedIn, Indeed, Google, ChatGPT, WhatsApp, Computrabajo and about 30 other sites are recognized in any spelling; other values are kept as written. Campaign details are kept with the application. Previously every career site application was recorded as "Career page". Reports show a logo or icon for every source, including unknown ones.
- **Connect with OpenRouter.** In Settings → AI, choose OpenRouter and select Connect with OpenRouter to sign in and let TryJobs store a key for your own OpenRouter account instead of pasting one. Usage is billed to your OpenRouter credits, the key is stored encrypted like any other, and no new environment variable is needed. TryJobs still cannot use ChatGPT or Claude consumer subscriptions.
- **Voluntary self-identification.** Settings → Hiring can add optional equal-opportunity questions to the application form, with the official wording for the United States, the United Kingdom or Canada, or your own questions. Every question has an "I don't wish to answer" choice, answers are stored apart from the application, never shown to the people who evaluate it and never used in scoring, and Reports shows them only in aggregate, hiding groups smaller than five people. Each job can turn them off.
- **Hiring notices.** Equal opportunity, pay transparency and AI-in-hiring notices can be shown on job pages, the application form or both, set for the workspace and switched off per job. Screening question templates cover common eligibility questions such as work authorisation and sponsorship.
- **Hiring in Canada.** Settings → Hiring now has Canadian templates for the hiring notices (Ontario, British Columbia, Prince Edward Island, New Brunswick and Québec, with French texts for Québec) and two new notices, accommodation and privacy. Jobs in Canada get non-blocking reminders in the job editor about the posting rules in force on 2026-12-04: pay range (Ontario, British Columbia, Prince Edward Island, New Brunswick), pay history questions, Ontario's AI statement, existing-vacancy statement, Canadian experience and accommodation rules, and Québec's French and privacy rules. The Canada self-identification question set is also shown in French, with the official French definitions of the Employment Equity Act, when the career site is in French. The reminders and templates are not legal advice; see Hiring in Canada in the jobs documentation for each rule and what stays with you.
- Try TryJobs on Cloudflare Workers without a container using the opt-in Workers and Supabase preview.
- Deploy TryJobs on Cloudflare Containers from a Git-connected Worker, with managed PostgreSQL and private S3-compatible storage.
- Self-host TryJobs on a VPS behind Cloudflare Tunnel using Docker Compose, with bundled PostgreSQL or a managed PostgreSQL endpoint such as Supabase in session mode.
- Recruiters can now add, edit and remove a candidate's work experience from the candidate edit panel. Previously work experience could only be set through the API, the application form or an import, and the dashboard only displayed it (#149).
- **Job overview.** Selecting a job opens a summary with its status, hired vs openings, active applications, applications past their stage's time limit, the pipeline by stage, upcoming interviews, open offers, recent activity and the hiring team. The editor moved to "Edit job"; old links open the overview.
- **Job lifecycle.** Jobs can be sent for approval from the editor: the approver approves (which publishes) or rejects with a reason, and the requester can withdraw or change the approver. Closing a job asks why (filled, cancelled, on hold, other) and can reject the remaining candidates in one step. Jobs have openings and close themselves as filled when hires reach them. Jobs whose apply-until date passes close automatically and notify the hiring team. Jobs can be duplicated from the list, and pay can be hourly.
- **Offers.** Offers can require approval before they are sent (Settings → Integrations → TryJobs Sign); any change to the terms needs a new approval. Offers expire at their respond-by date, the hiring team is warned 48 hours before, candidates get reminders, and recruiters can extend the deadline or re-issue a closed offer. Candidates see the offer in the portal on every delivery channel and can decline it with a reason. Offer letters can use your document templates (new variables `offer_title`, `offer_equity`, `offer_notes`), run over several pages, render any script and use the candidate's language for dates and money.
- **Offers inbox** under Hiring → Offers: every offer on the jobs you can see, with status, approval state and respond-by date, filterable by status, "Expiring soon", job and owner.
- **Interviews.** Panel interviews (several interviewers, one candidate invitation, a warning when the candidate is double-booked). Interviewers get their own email with a calendar file whatever video tool is used. Reminders about 24 hours ahead for candidates and interviewers. Candidates can confirm or ask for a new time from the portal. No-shows can be recorded, and interviews that ended without being closed are listed on the dashboard. A "Message for the candidate" field, separate from internal notes. The calendar has a week view and shows your own interviews by default.
- **Feedback.** Each interviewer sees the feedback they owe in their review queue, with in-app and email reminders when it is overdue. Recruiters can request feedback on an application from any teammate. Feedback is blind by default (others' scorecards stay hidden until you submit yours); turn it off in Settings.
- **Candidates and pipeline.** Applications have an owner (the job's recruiter by default), shown on cards and lists, with a "My candidates" filter. Each stage can have a time limit (SLA); applications past it are flagged, filterable as "No movement" and listed in a Home widget. Duplicate candidates can be merged with a preview and a choice per conflicting field. Saved views for the candidates directory and pipeline. "Add follow-up" creates a task from the candidate profile, and task owners are reminded when a task is due. Notes can be edited and deleted by their author and admins.
- **Resume photos as avatars.** When a candidate applies with a PDF or Word resume that contains their portrait and has no photo yet, TryJobs now uses that portrait as their avatar. The image is picked on your server (first page of a PDF, pictures in the body of a Word file), cropped square and stored like any uploaded photo, and nothing is sent to third parties. It is on by default, including for existing workspaces, and owners and admins can turn it off in Settings → Hiring → Use the photo in the resume. Recruiters can remove or replace any photo. It adds a database migration that runs automatically on start.
- **Candidate profile.** The profile works on one application at a time, picked in the header and kept in the page address. The main action is the application's next step (see Step-aware actions); a menu lists every stage. A rejection shows Undo, which reopens the application without emailing the candidate.
- **Rejections.** Rejection emails can be held back 1, 4, 24 or 72 hours and are cancelled if the application is reopened first.
- **Email.** Candidate replies are no longer lost: every candidate email has a Reply-To that reaches the team, and a reply that can't be matched to an application is kept as an unlinked Inbox thread. The team is notified of replies from the provider webhook and from the connected mailbox. Resend bounce and spam-complaint handling (set `RESEND_WEBHOOK_SECRET` and point a Resend webhook at `/api/webhooks/email-events/resend`): affected emails are marked, the sender and admins are alerted, and the address goes onto a suppression list (Settings → Email). Bulk email has a preview, is queued and retried, and carries an unsubscribe link. Email templates have per-language versions, version history and "Send me a test". Stages can have a "Shown to candidates as" name used in the portal and in every candidate email.
- **Candidate portal.** Notifications are shown in the candidate's language. Erasure requests notify owners and admins and send the candidate an acknowledgement.
- **Embed widget.** `data-apply="inline"` applies inside the widget, and every question type is supported.
- **API, webhooks and automations.** `POST /api/v1/applications/{id}/reject` accepts `{ reasonCode, note, sendEmail, templateId, emailDelayHours }`. `PATCH /api/v1/applications/{id}` sets the owner, and stages accept `slaDays`. New offer approval and deadline endpoints and the `offers:approve` scope. New events `application.withdrawn`, `offer.created`, `offer.sent`, `offer.accepted`, `offer.declined`, `offer.withdrawn`, `offer.expired`, `scorecard.submitted` and `interview.no_show`, and workflow triggers for `application.withdrawn`, `offer.accepted`, `offer.declined` and `scorecard.submitted`. Automations `move_stage` and `set_status` accept `toStageId`/`toStageKind`, a rejection reason and `sendEmail`, also in the builder. New MCP tools for offer approval and deadlines, `applications_set_owner`, and interview fields for panels and candidate messages.
- **Step-aware actions.** The candidate page, pipeline and candidates list show only the actions an application allows at its step, and the header shows the real next step (record an interview outcome, create or send the offer, record the candidate's decision, hire). Actions that are not available yet explain why. "Move to Offer and draft offer" is in the stage menu at the interview stage. "Hire without an offer" asks for a reason, which is kept in the timeline. Pending offer approvals can be approved or rejected from the Offers inbox.
- New scheduler jobs: `task-reminders`, `offer-deadlines`, `interview-reminders` and `job-expiry`. They run inside the bundled scheduler; operators with a custom scheduler should add them (see Operations).
- **Settings › Hiring** groups blind feedback, rejection reasons and Gravatar. Integrations configured on the server show a setup guide with the variables to set.
- **Career site language.** Choose the career site's language in the career page builder (Template → Language). The career page, job pages, application form and its validation, legal pages, cookie banner and embed widget use it for every visitor. Existing career pages stay English; starting text for new or reset pages comes in the chosen language.
- The staff sign-in and invite-only sign-up screens show "Looking for a job? See open positions" when the career page is published.
- Dashboard stage moves can email the candidate on request: choosing a stage that suggests an update email asks first, with "Email the candidate" off by default; board drops offer "Email candidate" on the confirmation toast; bulk moves have a checkbox.
- "Not a duplicate" on the duplicate-candidate alert remembers the decision for that pair, and it can be undone from the candidate page.
- "Portal access link" in the candidate ⋯ menu jumps to the one-time candidate portal link.

### Changed

- **One set of rules for every decision.** Moving a candidate into a Hired or Rejected stage is now a decision everywhere: the board and bulk actions open the rejection dialog or a hire confirmation, and the API and automations need the hire or reject permission. Hiring from any surface, including an accepted offer, withdraws the candidate's other active applications and closes their open offers, and pending signature requests are voided. Rejecting or withdrawing an application closes its open offers.
- Stage-update emails are sent only on forward moves into stages with candidate emails turned on, and are re-checked at send time. Reopening an application no longer emails the candidate unless asked.
- Webhooks, workflows and the realtime feed receive the same event payload whatever caused the change, and `application.status_changed` is emitted for every status change.
- A job with active applications, interviews or offers can't be moved to the trash; a trashed job is closed and restores as a draft. Saving a published job never unpublishes it; unpublishing is a separate, confirmed action. Apply-until keeps the job open through the end of that day in the workspace time zone. Drafts, closed and expired jobs accept no applications from any channel.
- Every application, whatever its channel (career page, portal, public API, REST, MCP, pool, import, manual add), is created the same way: the same duplicate rule (an active or hired application blocks, a rejected one doesn't), scoring, consent, emails and `application.created` payload. The candidate's language is captured when they apply.
- A privacy notice is shown on every application form and consent is recorded even when legal pages aren't configured. Applications keep the question wording the candidate saw.
- The offer respond-by date must be on or before the start date (the rule was inverted) and ends at midnight in the workspace time zone. The new-offer form starts from the job's title and pay range. Every offer decision notifies the hiring team, including signatures. Currency must be an ISO 4217 code.
- Interview notes are internal only and are never sent to candidates, calendars or the portal. Editing an interview only contacts the candidate and providers when the time, length, format, place, link or interviewers change. Submitting feedback needs the "Submit interview feedback" permission and an interviewer or hiring-team role.
- The candidates directory filters match any of a candidate's applications, and actions ask which application when there are several. Search matches first and last name in any order. Board filters stay in the address. Rejecting, hiring or withdrawing in the review queue moves to the next candidate.
- Failed candidate emails are retried over about nine hours and alert the sender and admins when they finally fail. All composer email uses one sending path and carries a plain-text part.
- Portal magic links are only sent to existing candidates. Workspace invitation emails report when they fail to send.
- Navigation: Hiring has Jobs, Pipeline, Offers and Inbox; Work has Tasks, Review queue and Calendar. The Home "Approvals waiting" card lists job and offer approvals waiting on you. One English term per concept across the app ("job", "application").
- The public API answers a duplicate application like a first one and uses 404, 409 and 422 for other refusals. `DELETE /api/v1/jobs/{id}` returns 409 while the job has active work. Invalid `status` filters return 422.
- Deleting a candidate through the API needs the new `candidates:delete` scope; `candidates:write` no longer allows it. Creating a job through the API needs `jobs:create`, setting a job open needs `jobs:publish`, and closing needs `jobs:write`. Recreate integration keys that relied on the old scopes.
- SCIM provisioning maps custom roles by key and refuses unknown roles instead of assigning recruiter.
- The `mail.received` webhook event is removed; it never fired.
- **Breaking (API and automations): hiring needs an accepted offer.** REST `POST /api/v1/applications/{id}/hire` and moves into a Hired stage, MCP `applications_set_status`, and the `set_status` and `move_stage` automation steps answer 422 `offer_required` when the application has no accepted offer. Send `withoutOfferReason` to hire anyway; the reason is kept in the timeline and in the `application.hired` webhook as `hiredWithoutOffer.reason`. Accepting an offer still hires as before.
- **Offers can only be created at an Offer stage** (or a custom stage after it), for an active application with no open offer, from every surface. REST answers 409 with `offer_stage_required`, `offer_already_open` or `application_not_active`.
- Interview feedback opens once the interview has ended; canceled interviews and no-shows take none. Feedback can't be requested on closed applications. The candidate portal shows the Offer step only once an offer reaches the candidate, and an expired offer can no longer be declined from the portal.
- Anonymous applications are limited to 3 per address per hour and 300 per job per hour, and anonymous AI resume parsing falls back to the built-in parser after 300 parses per workspace per day. Re-applying with the email of a trashed profile starts a new profile instead of reviving the old one.
- Inbound email without a reply token is linked to a candidate by sender only when Postmark or Resend report a passing SPF, DKIM or DMARC result; otherwise it arrives as an unlinked Inbox thread.
- Short-lived signed tokens (upload links, OAuth state, signing sessions) use a derived key, so tokens in flight during the upgrade stop working and must be requested again.
- SCIM refuses to deactivate, demote or change the email of a workspace owner. Regex conditions in workflows are limited in length and nesting. Career-page rich text keeps only YouTube, Vimeo and Loom embeds.
- Dependencies updated to current releases, including Next.js 16.4.6, React 19.3, AI SDK 7 with its provider packages, Better Auth 1.7.29, react-email 6, Motion 14, Slack SDK 8, imapflow 2 and SimpleWebAuthn 14. Passkey registration prefers an ML-DSA-44 key where the runtime supports it. Node.js 22 and the supported PostgreSQL versions are unchanged.
- Employment type, workplace and application source are translated everywhere, and job details read "Engineering · Remote (Americas) · Full-time" without repeating "Remote".
- New jobs can be published from the last step of the job editor.
- Evaluate opens as a centred dialog, and the interview dialog uses a calendar picker and a time menu.
- Settings use one save model: single switches save immediately; grouped fields have Save and Discard, enabled only when something changed. Lists such as rejection reasons are denser.
- Account language settings moved to a Preferences tab and save as soon as you pick them.
- In the candidate portal, candidates see step names from each stage's meaning or its public name, never internal stage names.
- Career pages: the public job page no longer repeats sections the description already covers and hides scoring keywords; phones get a sticky Apply button and compact job facts; the call-to-action text is readable on any brand colour, which comes from the company brand colour unless the career page overrides it.
- **Public addresses.** The workspace served at the root of `TRYJOBS_URL` has its career page at `/`, jobs at `/jobs/<slug>` and applications at `/apply/<slug>`. Copied links, shares, emails, the API (`hostedJobUrl`, `hostedApplyUrl`, `boardUrl`), MCP and the sitemap use these addresses. Old `/board/<slug>/...` links of that workspace redirect permanently (308) with their query string; other workspaces keep `/board/<slug>`. Public jobs API responses include `language` and `ui`, and public application validation is in the career site's language.
- **Stage moves are quiet by default.** Moving a candidate in the dashboard or through TryJobs's assistant no longer emails them unless you choose to. The stage setting is now "Suggest emailing candidates when they move here". Moves by REST API keys, MCP tools and automations still email on a forward move into a stage with candidate updates on, as before.
- "Remove TryJobs branding" now hides "Powered by TryJobs" on the career page, job pages, application form, candidate portal and its sign-in screens, legal pages and emails. The cookie notice no longer names TryJobs.
- `AI_ENCRYPTION_KEY` is optional: without it, stored secrets are encrypted with a key derived from `BETTER_AUTH_SECRET`. Settings warn about encryption only when no usable key exists, for example a malformed `AI_ENCRYPTION_KEY`.
- Stage time limits are called plazo / prazo / Frist / délai / termijn in the translated interfaces instead of "SLA". Team roles are translated.
- Workspace security policies (IP allowlist, email domain, session risk, required 2FA) now also apply to `/account` and `/people`.
- Duplicate detection needs the same email, phone, LinkedIn or GitHub profile, or the same first and last name; people who only share a first or last name are no longer flagged, and each suggestion says why it matched. The MCP `candidates_find_duplicates` tool follows the same rule and returns a confidence and reason.
- **Gravatar is on by default**, so candidates who have a Gravatar profile show their picture instead of initials. This applies to new workspaces and to existing workspaces that have never saved a workspace setting; workspaces whose settings were saved before keep their current choice. Owners and admins can turn it on or off in Settings → Hiring.
- On phones, the candidate page's decision bar wraps so "Move to …" is never cut off, and the empty automatic-evaluation row no longer truncates its text.
- **Wider pages.** Dashboard pages use the full width of the screen up to 1600 px instead of 1280 px.
- The candidate page keeps its previous layout, now at full width: header card with the decision bar (stage stepper, Evaluate, Move to stage and the next step), a Details card and an Activity feed. The automatic evaluation is a visible primary button again, and the Evaluation tab shows the team's feedback first, then the automatic evaluation.
- Creating an offer no longer points you to a letter template: the Offers tab has one "Create offer" button and a letter template is optional. Offer action buttons share one style.
- Scheduling an interview opens a centred dialog instead of a side drawer.
- People appear with their photo on the candidate page and pipeline cards (candidates, owners, interviewers, authors), and menus, selects, popovers and tooltips animate closed as well as open.

### Fixed

- Candidates can sign in to the portal with an emailed link again. Since 0.5.2 the confirmation step refused the sign-in in browsers that send an opaque origin for that page (Chrome, Edge and other Chromium browsers), so candidates were returned to the sign-in page with an invalid-link error.
- Hiring several applications at once no longer records two hires for one candidate. A bulk hire that includes more than one application of the same candidate is refused with a clear error and nothing is changed; hire the intended application, which withdraws the others.
- Candidate offer reminders no longer stop for newer offers once many older sent offers have used up their reminders or have reminders turned off.
- Merging duplicate candidates no longer blocks an offer sent for e-signature through DocuSeal: the surviving candidate can open the signing page from the portal, and the offer's signer record moves with it.
- ChatGPT can connect to TryJobs's MCP server again. ChatGPT now identifies itself with a client metadata document that prefers `private_key_jwt` but also offers `none`; TryJobs rejected it as an unverifiable app. TryJobs now accepts a client whose `token_endpoint_auth_methods_supported` includes `none`. If ChatGPT still shows the error, remove the TryJobs connector in ChatGPT and add it again.
- Moving a candidate into a Rejected stage no longer rejects silently, without a reason and with an automatic email.
- Feedback on one interview no longer overwrites another, and feedback submitted from the dashboard clears the review queue.
- Calendar syncs no longer retry forever or recreate events for cancelled or past interviews. Rescheduling through the API or AI no longer resets the duration to 45 minutes or drops the video link. Phone-to-video changes get a link with Google Calendar connected. Interviews can't be scheduled on closed applications. Queued interview emails are not sent after a cancellation. The Outlook calendar permission scope is corrected.
- A signed offer letter always matches the offer terms. Portal signing records consent, IP and browser. A signature that arrives after expiry or for a withdrawn offer no longer retries every minute; the recruiter is told instead. Withdrawing an offer no longer fails when DocuSeal is slow, and decisions cancel the open signature request.
- Document requests can't overwrite an accepted upload, keep cancelled requests in history, version re-uploads and remind candidates when due.
- The pipeline board no longer shows candidates in the trash. Hired candidates can't be moved to the trash. Bulk trash and restore are audited. Status and stage labels are translated consistently.
- Emails that failed to send are no longer recorded as sent, identical messages sent on purpose are no longer deduplicated, mailbox sync no longer skips mail arriving mid-sync or merges unrelated threads, and linking an Inbox thread respects role scope.
- Dashboard job creation no longer creates jobs the creator can't see or duplicate drafts. Hiring team changes save the role, keep at least one recruiter and notify the person added. The public API no longer exposes internal keywords. Resumes upload to the right workspace on multi-workspace installs, and a renamed zip is no longer accepted as a resume. Departments differing only in case are merged.
- Lost webhooks between commit and delivery are recovered automatically. The OpenAPI document reports the real version.
- The navigation no longer runs under the create button at tablet widths, and the cookie banner no longer covers the portal sign-in button on phones.
- Inbound email attachments are no longer dropped on local storage, and the per-recipient portal magic-link limit now applies.
- Drafts in the Offers inbox no longer show a respond-by date, and completed tasks no longer show red overdue dates.
- The Jobs list total reads "8 jobs" instead of "Total 8 8 items".
- The navigation bar no longer disappears, and the page no longer freezes or jumps, when a menu, select or dialog is opened while the page is scrolled down.
- Sign-in pages no longer log hydration and script errors when a password manager such as Keeper adds its icons to the form. The language selector on sign-in, portal and onboarding screens is a compact menu instead of a stretched native list.
- Members who still hold the legacy `member` role show and act as Recruiter; their role select is no longer blank and role counts are correct. Previously they had no permissions at all.
- The candidate portal honours "Show hiring team" and no longer shows interviewer names and photos when it is off.
- Every teammate in the Team directory opens a profile, including people without a username.
- Search engines could not read robots.txt or the sitemap (both redirected to the staff sign-in) and could index the sign-in and sign-up pages, so people arriving from search landed on the staff sign-in. Those pages now send `noindex`, robots.txt lets crawlers see it, and unknown public addresses show the career site's 404 instead of the sign-in. Already indexed sign-in pages drop out after Google recrawls them; request removal in Google Search Console to speed it up.
- The career page's canonical URL, social previews and job structured data use the public address, and public pages no longer fall back to TryJobs's product description in search results.
- Regenerating an automatic evaluation with nothing changed no longer adds another timeline entry, each entry carries the stored score, and fast repeated clicks run one evaluation.
- The Playful career template shows the icons recruiters pick for chips and overview facts, and its value artwork, again.
- Filter menus no longer list a raw "__all__" option next to "All". The offers inbox counts only sent offers as expiring soon.
- Replying from a candidate's Communication tab continues the same thread with a "Re:" subject instead of opening a blank email; replies carry the headers mail clients thread by and can be answered later from the Inbox. Messages you sent no longer show as unread, HTML-only replies are no longer stored blank, emails to addresses that differ only in letter case appear in the conversation, and mail sent from the connected mailbox's own address counts as sent by the team.

### Removed

- The "For you today" card on Home, the job page's "Job actions" card, the internal account id on the Account page, and scoring keywords on public job pages.
- The "Use an older passkey" sign-in option and its email-based passkey lookup; passkey sign-in without an email keeps working.

### Security

- REST API keys act as the member who created them: their current permissions and role scope apply to every request, out-of-scope records answer 404, and a key stops working when its creator is removed or suspended.
- Automations check the workflow creator's role scope before every action, and automation emails can only go to the candidate concerned or a workspace member.
- Internal interview notes were included in candidate emails, calendar invitations and Google events; they no longer are.
- Interview availability, sync retries and scorecard submission check permissions and job scope.
- Magic links no longer let anyone create candidate records by entering an email address.
- Merging a duplicate erases its profile data and keeps consent and privacy records on the surviving candidate.
- Cal.com, inbound email and DocuSeal webhook secrets are stored encrypted. Existing secrets keep working and are re-encrypted the next time the integration is saved. Webhook endpoints are throttled per address, cap the body size and answer an unknown workspace and a bad signature the same way; replayed Cal.com deliveries are ignored.
- Invitations require proof of control of the invited mailbox. Password sign-in locks for 15 minutes after 10 failed attempts on one account.
- Workspace IMAP and SMTP servers, for the connected mailbox and for outbound email, must not be private or internal addresses, and every connection goes to the validated address. Set `TRYJOBS_ALLOW_PRIVATE_MAIL_HOSTS=true` if your mail server is internal; workspaces that already send through one will fail until you do.
- AI provider calls refuse hosts that resolve to internal addresses unless `TRYJOBS_ALLOW_LOCAL_LLM=1`, and candidate-provided text is fenced off from model instructions. Workflow `http_request` actions can no longer leak workspace secrets through candidate-controlled text.
- `/uploads` serves only verified images and sends every other file as a download; DOCX uploads are checked for zip bombs; unreferenced anonymous uploads are cleaned up by the `candidate-reconciliation` job. TryJobs sends a baseline Content-Security-Policy and a report-only script policy.
- The hosted application form answers an email that already applied like any other, so it can't be used to check who applied. Portal magic-link responses no longer reveal through timing whether an address is known.
- Offer reminder emails respect the suppression list. Replies sent through the connected mailbox check the suppression list and are sanitized.
- Role scope and permissions: the candidate merge preview hides applications on jobs you can't open; offer terms are left out of generated documents for members who can't manage offers; scorecard counts in MCP `candidates_compare` follow blind feedback; the AI assistant lists only your own upcoming interviews unless you can manage interviews; in-app automation alerts only go to members who can open the candidate; mentions, the talent pool, new mailbox threads and scorecards follow role scope; revoking an API key with broader access than your own is refused.
- The portal "Add to calendar" file can no longer be given extra entries through an interview's location, and repeated reschedule requests no longer notify the hiring team each time. Native signing caps codes and attempts per recipient.
- Recipient and sender addresses are redacted in structured logs. Release workflows use pinned actions and least-privilege tokens.
- Next.js is updated to 16.4.6, fixing the advisories reported against 16.4.1, and the unused, deprecated `@better-auth/cli` is removed. A full dependency audit reports no known vulnerabilities.
- Stored secrets (AI provider keys, mailbox and SMTP credentials, integration tokens, webhook secrets) are encrypted even without `AI_ENCRYPTION_KEY`, with a dedicated key derived from `BETTER_AUTH_SECRET` (HKDF). Setting `AI_ENCRYPTION_KEY` later keeps every stored credential readable and new secrets use it. If you rely on the derived key, rotating `BETTER_AUTH_SECRET` makes stored secrets unreadable: set `AI_ENCRYPTION_KEY` first.

## [0.5.3] - 2026-11-22

This patch release fixes connecting Claude and other MCP apps, makes the AI answer in the language of your jobs and candidates, and fixes invitations, application emails, resume parsing from public applications and the Deploy to DigitalOcean button. No migrations.

### Fixed

- The "Invite teammates" sheet no longer reports "Done" when no invitation was sent. It now shows an error (or a warning when only some invitations went out) with the reason, and keeps the rejected rows in the form so you can fix them. Toast details are also readable again on the dark toast background (#139).
- Invited teammates can join with Google (or any other sign-in provider the workspace has enabled) straight from the invitation page, instead of having to create a password first. The password form only shows when password sign-in is enabled. An invited person who signs in from the login page without opening the invitation email now joins the workspace directly, and after signing in from an invitation the invitation is accepted without a second click (#137).
- The "new application" email now goes to the job's hiring team, the same people who get the in-app notification. Jobs without a hiring team keep the previous behavior and email the workspace owners. Only active members receive it (#126).
- Resumes sent with an application through the career page or `POST /api/public/v1/jobs/{slug}/applications` are now parsed like a dashboard upload: the AI structured parse when AI is configured, the heuristic parse otherwise. Previously their summary, skills, experience and education stayed empty (#123).
- Outgoing requests that TryJobs checks against private networks failed on Node.js 20 and later with "Invalid IP address: undefined". This broke connecting Claude and other MCP apps that publish a client metadata document (the consent page showed `client_metadata_unverifiable`), and requests to Cal.com, DocuSeal, outgoing webhooks and logo downloads. Requests now go to the validated address again (#136).
- AI features answer in the language of the content they work on instead of defaulting to English: candidate scoring, interview questions, briefs and scorecards follow the job posting; resume summaries follow the resume; email drafts and replies follow the conversation; job drafts follow what the recruiter wrote (#135).
- The "Deploy to DigitalOcean" button works. DigitalOcean reads the button spec only from `.do/deploy.template.yaml` (nested under `spec:`) and accepts one service plus a dev database, so the button now deploys a trial install that runs migrations, the scheduler and the web server in one container. For production, deploy the full topology from `deploy/digitalocean/app.template.yaml` or `tryjobs deploy digitalocean prepare`.
- DigitalOcean App Platform: the scheduler worker in `deploy/digitalocean/app.template.yaml` could not reach the web service, so scheduled jobs (email delivery, webhooks, evaluations) never ran. It now uses `TRYJOBS_INTERNAL_URL=${web.PRIVATE_URL}`. If you deployed from this template, add that variable to your scheduler component.

### Changed

- Dutch (nl-NL) interface translations updated.

## [0.5.2] - 2026-11-18

This patch release fixes TryJobs AI with Anthropic models and makes the candidate portal reachable in the public demo. No migrations.

### Fixed

- TryJobs AI with Anthropic models failed with "tools.N.custom: For 'integer' type, properties maximum, minimum are not supported". Tools are now sent to Anthropic without strict mode, which also rejected more than 20 strict tools per request; TryJobs still validates every tool call against its own schema.
- Public demo: the candidate portal sign-in page has an "Explore as a sample candidate" button that opens the portal as a seeded candidate of your demo workspace (or sends you to the demo entry first), and the sandbox careers preview links to the portal. Previously the only way in was a card on a candidate's profile.
- Public demo: the careers page introduction is back to its short original text, and the hero subheading is empty again.

## [0.5.1] - 2026-11-18

This release fixes the findings of a security and correctness audit. It adds
one database migration (new indexes, a nullable document version column and a
job slug index that ignores trashed jobs), applied by `tryjobs update` as usual.
Before upgrading, check three things: API keys created by members who have
since left the workspace stop working and must be re-issued; production
secrets made of repeated or low-variety characters are now rejected at
startup; and deployments that relied on the `X-Forwarded-Peer` header must
list their extra proxy hops in `TRUSTED_PROXY_IPS`.

It also removes the anonymous install telemetry, fixes talent pool assignment, adds the Claude 5.5 and Fable 5.x models, and polishes the public demo, the career page templates and the candidate portal sign-in.

### Security

- Automation emails and workspace email templates now HTML-escape candidate-controlled values (names, job titles, links) and sanitize the final HTML, so a candidate can no longer inject links or markup into emails sent to others. Queued automation emails are sanitized again at delivery.
- Mailbox replies and new messages composed in the editor are sanitized server-side before sending.
- Updating, archiving, assigning, marking read, replying to and linking mailbox threads, and AI thread summaries and reply suggestions, now respect the member's role scope, like the Inbox reads do.
- The inbound email webhook caps request size (413), and answers an unknown workspace the same way as a bad signature.
- Inviting someone who is already a workspace member (single or bulk) no longer changes their role. Previously an owner could be demoted to viewer by inviting their email.
- The client IP used for IP allowlists, rate limits and audit logs no longer trusts the client-settable `X-Forwarded-Peer` header. TryJobs reads `X-Forwarded-For` from the right, skipping addresses listed in `TRUSTED_PROXY_IPS`. If you relied on `X-Forwarded-Peer`, list your extra proxy hops in `TRUSTED_PROXY_IPS` instead.
- Server actions posted from `/settings/security` are no longer exempt from forced 2FA, required-passkey and forced-password-change checks, and the IP allowlist and email-domain policy now also apply to the security pages.
- Reauthentication tokens are single-use. Deleting a passkey, adding one when you already have one, creating SCIM tokens and registering SSO providers now require a fresh passkey confirmation.
- Session risk detection compares the real browser and operating system instead of the constant "Mozilla" prefix, and is enabled by default when no setting exists, matching the settings page.
- The people profile lookup only returns active members of your workspace, and profile links (LinkedIn, GitHub, website) must be http(s).
- Demo mode now also blocks magic-link and passkey sign-in.
- The passkey sign-in compatibility lookup no longer reveals whether an email has an account.
- Role resolution fails closed when a member's role cannot be determined.
- Publishable API keys (`pk_`) only list and read jobs that are public on the career page, with public fields only, and can no longer apply to draft or closed jobs.
- API keys stop working when the member who created them is removed or deactivated, or their account was deleted. Re-issue such keys from an active account.
- Automations no longer run with the permissions of a deactivated or suspended workflow creator.
- `GET /api/v1/activity-events` requires a key created by a member whose role is not limited to specific jobs, matching the MCP activity tool.
- API key and webhook management enforce `integrations:manage` and the matching API scope in the data layer, not only at their call sites.
- MCP OAuth: a client that requests only `offline_access` or `openid` style scopes gets a minimal read set (`candidates:read`, `jobs:read`) instead of every scope.
- Assigning candidates from the Talent Pool to a job checks the caller's job and candidate access, so restricted roles can no longer assign out-of-scope candidates or assign to out-of-scope jobs.
- The "possible duplicates" banner on a candidate page no longer shows candidates outside the viewer's role scope.
- Trashing, restoring and permanently deleting a single candidate respect role scope. DSAR erasure and the deletion worker are unaffected.
- Talent Pool reads require `candidates:view` and the open-job picker requires `jobs:view`.
- Candidate LinkedIn, GitHub and website links are limited to http and https in the dashboard, REST API and candidate portal (the REST API used to accept any scheme; the dashboard used to require https and now also accepts http).
- Candidate portal sign-in links are no longer consumed when the link is merely opened, so email scanners can no longer burn them. Opening the link shows a confirmation page and sign-in happens when the candidate selects the button. Links already sent keep working.
- The public job page no longer sends internal job columns (workspace id, creator, evaluation mode, application and board configuration) to the browser.
- The portal's presigned-upload routes are rate limited per candidate and return 400 instead of 500 on malformed JSON.
- CAPTCHA verification times out after 5 seconds and fails closed when the provider is unreachable or returns an unreadable reply.
- Portal rate-limit keys no longer fall back to a fixed built-in secret in production.
- The dependency audit ignores [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) (ReDoS in `picomatch` 4.0.7) until a patched version exists. `picomatch` only reaches the install through test tooling (`vitest`, an optional peer of `better-auth`), never runs in a TryJobs server, and is only given glob patterns written by developers.

### Added

- Claude Sonnet 5.5, Opus 5.5, Haiku 5.5, Fable 5.1 and Fable 5.2 are in the Anthropic model list in **Settings → AI**.
- Failed AI provider calls are now recorded. **Settings → AI** shows the last error, and the dashboard lists AI under the integrations that need attention, instead of features silently falling back to their non-AI path. Saving new AI settings clears the recorded error.
- **Test connection** in **Settings → AI** also checks structured output, which resume parsing, scoring, job generation and other AI features need. A model that answers plain text but rejects structured output now fails the test with the provider's reason.

- Public demo: a "View as candidate" card on sample candidates opens the candidate portal signed in as that candidate, with no email or login. It only works when `DEMO_MODE=true`, inside the visitor's own sandbox and for its seeded candidates. Demo data now enables the candidate portal and includes pending document requests.

### Changed

- Production secrets (`BETTER_AUTH_SECRET`, `AI_ENCRYPTION_KEY`, `STORAGE_UPLOAD_SECRET`, `CRON_SECRET`, `TRYJOBS_SETUP_SECRET`) must be at least 32 random-looking characters. Repeated or low-variety values such as `aaaa...` are rejected at startup. Values from the `tryjobs` CLI and `openssl rand -base64 32` or `-hex 32` are accepted.
- Duplicate SCIM `POST /Users` now returns `409 Conflict`, as does a POST whose email belongs to an account outside the workspace. Identity providers that re-POST existing users will see the conflict.
- `GET /api/reports/advanced` accepts only `days=30`, `90` or `365` (default 90), the ranges the Reports page offers, and returns 400 otherwise.
- The withdrawn Automations HTTP API (`/api/v1/automations`) answers `410 Gone` in the standard error envelope and is no longer listed in the OpenAPI document.
- `compose.yaml` forwards OAuth credentials, `TRUSTED_PROXY_IPS`, `RATE_LIMIT_STORE`, `LOG_LEVEL`, `NATIVE_SIGN_SESSION_SECRET`, retention, Turnstile, database pool and email settings to the app, scheduler and migrate services, and includes the `docuseal` service under the `esign` profile. It no longer sets the deprecated `NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL` aliases; if you set only those in `.env`, set `TRYJOBS_URL` instead.
- `.env.example` and the configuration reference cover every environment variable TryJobs reads. The `EMAIL_FROM` example uses a reserved domain and the `LOG_LEVEL` default is documented as `info`.
- Added indexes on foreign keys of evaluation jobs, mail threads, mail messages and candidate messages to speed up deletes and lookups.
- Turborepo passes runtime secrets and optional integration settings through to tasks started via `turbo`.
- The candidate portal sign-in page now matches the staff sign-in page and only shows the methods enabled under portal settings. Candidates see one email field at most: a password field, a sign-in link button, or a switch between the two when both are enabled. Social providers appear as round buttons, and passkey and social buttons sit above the email form. The access code entry is a small link. After a sign-in link is sent, the form shows a "Check your inbox" confirmation.

### Fixed

- Concurrent inbound deliveries of the same email no longer break attachment saving.
- Failed emails in the delivery log show the real, sanitized provider error instead of "No configured workspace email sender".
- Inbound attachment links in a candidate conversation open the right file. The legacy download route writes an audit event and sends `X-Content-Type-Options: nosniff`.
- Interview calendar invites use a stable UID per interview with DTSTAMP, SEQUENCE and METHOD:REQUEST, so reschedules update the same calendar entry, and cancellations send METHOD:CANCEL. The `.ics` file is now attached to interview emails.
- Outbound messages record the sender address actually used (per-recruiter identity or workspace sender) instead of `EMAIL_FROM`.
- The inbound email webhook returns 5xx for transient failures so providers retry, and 400 only for unusable payloads.
- Resend inbound attachments that cannot be fetched or are too large are logged instead of dropped silently.
- The shareable invite link page lets new people create an account (`/signup?invite=...`) and join. Joining through a link is recorded as `member.joined` in the audit log.
- SCIM `userName` filters match exactly (case-insensitive) instead of treating `%` and `_` as wildcards. `externalId eq` is supported and other filters return `400 invalidFilter`. PUT and PATCH update the member in the URL, PATCH accepts `"True"`/`"False"` for `active`, and the ServiceProviderConfig no longer claims sorting support.
- An inbound automation webhook whose duplicate receipt disappears mid-request returns an error instead of a fake duplicate with an empty event id.
- `limit` query values such as `10abc` or `1.5` are rejected instead of silently truncated.
- Replayed idempotent API responses carry the `Idempotent-Replayed: true` header.
- Evaluations saved from the candidate page go through the same writer as the REST API, keep their criteria, and show the real permission error instead of "Unable to save evaluation".
- PATCH on a job validates salary rules (minimum not above maximum, currency and period required) against the stored values, not only the fields in the request.
- The hidden honeypot field now exists on the hosted apply form, the portal apply form and the embed widget, so simple bots that fill it are rejected.
- The sitemap no longer lists jobs that are scheduled for the future or past their closing date.
- When no email sender is configured in production, requesting a portal sign-in link reports a failure and logs it instead of claiming the email was sent.
- A database failure during portal rate limiting is no longer shown to candidates as "too many attempts".
- The public API and the public site always pick the same workspace when no API key is sent.
- The root job page (`/jobs/<slug>`) includes JobPosting structured data, like the board job page.
- The legal page browser title no longer contains a stray comma.
- Accepting or declining an offer behaves the same from the dashboard, the REST API and the MCP tools: the application is locked first, an accepted offer is refused unless the application is still active, and the offer's `updatedAt` is always refreshed.
- Interview calendar and video events created from the REST API and the dashboard edit form use the same time zone as the candidate's invite email instead of always UTC: the zone supplied with the request, then the scheduler's profile zone, then the workspace time zone, then UTC. Reschedules and cancellations keep the original invite's zone.
- Private resume downloads in workspaces with more than 5,000 candidate files no longer go through a truncated lookup.
- Failed deletions of document and saved-signature files from storage are logged with the storage key, so orphaned objects can be cleaned up.
- "Candidates tracked" on Reports, and the "Jobs to approve" and "Jobs at risk" cards on the dashboard, no longer count sample records from "Load sample data".
- Source conversion on Reports is cohort-based (applications received in the window and how many of them were hired), so it can no longer exceed 100%.
- A legacy hire with no stage history is dated by its application date instead of its last-edited time, so editing an old record no longer moves it into a newer reporting window.
- "Jobs at risk" on the dashboard shows the most severe jobs first.
- "Interviews today" on the dashboard no longer counts canceled interviews.
- Scheduled reports run at the same local time in the workspace time zone, without drift across daylight-saving changes, and a late cron tick no longer shifts the schedule.
- A failing scheduled report is retried with a growing delay (15 minutes up to 12 hours) instead of once a day, and after 5 failed runs in a row its creator gets an in-app notification.
- `POST /api/reports/schedules` returns 400 for a malformed JSON body instead of a server error.
- Downloading an older version of a document serves it with the MIME type it was uploaded with. Versions created before this release fall back to the document's type.
- Trashed jobs no longer reserve their URL slug, and restoring a trashed job whose slug was taken by a newer job brings it back under a fresh unique slug instead of failing.
- Moving a candidate on the pipeline board no longer fails with "Unable to move" when someone changes a stage's type at the same moment: a move that Postgres aborts as a deadlock victim is now retried.
- **Assign to job** from the talent pool failed with a database error (`42P10`) on every attempt. It works again.
- AI features that return structured data (resume parsing, job generation, candidate scoring and others) failed with Claude Sonnet 5.5, Opus 5.5 and Fable 5.1 and newer and fell back to their non-AI path. TryJobs now uses the provider's native structured output for these models (`@ai-sdk/anthropic` 3.0.143).


- Candidate headers show email addresses and phone numbers directly, and avatar initials scale proportionally to their frames.

- Profile photos stay centered in their avatar frames. Replaced the Seedface dependency with lightweight initials when a photo is unavailable.

- Demo and first-run example data use coherent candidate profiles, fictional contact details, local portraits and downloadable PDF resumes. First-run data includes evaluations for candidates who have advanced past application review; demo timelines include candidates who need follow-up. Example content no longer repeats “Sample” throughout the recruiter experience, while the workspace disclosure and safe removal remain available.
- Demo resumes use the configured storage provider, including S3.
- The public demo (`DEMO_MODE=true`) starts in English for every visitor, whatever the browser language, until the visitor picks another language. Email language settings in the demo now read in English too.
- The interface language on the account page sits in a titled card with a description and a Save button, matching the email language card below it.

- Demo and first-run example jobs have complete descriptions (role and team, responsibilities, requirements, nice-to-haves, benefits, work model and hiring process). The demo career page, terms of service, privacy policy, cookie policy and candidate notice use fuller fictional copy with `.example` contact addresses.
- The cookie banner on public pages now closes cleanly when you accept, choose necessary only, save preferences or press the close button, and stays closed on later pages and reloads. Closing it with the X now records a necessary-only choice. The exit animation is skipped when reduced motion is requested.
- The Playful career page template now uses its rounded corners on job detail and application pages too, including when the page was saved with sharp corners from another template.
- The two-part badge in the Playful template hero now has an even inset around the inner pill and keeps its shape with long translated text.

### Removed

- The anonymous install telemetry collector (`apps/telemetry`) and its documentation page. TryJobs and its CLI no longer send any usage data.

## [0.5.0] - 2026-11-10

TryJobs now speaks six languages. The web app and the interview emails are
translated into Spanish, French, German, Brazilian Portuguese and Dutch, with
English as the source language. There are no database migrations and nothing
to configure; run `tryjobs update` as usual.

### Added

- The web app is available in English, Spanish, French, German, Brazilian
  Portuguese and Dutch. TryJobs picks the language from the browser, and each
  person can change it in Settings → Account or on the sign-in and onboarding
  screens. Interview emails go out in the candidate's language. Translations
  are managed through Crowdin (`crowdin.yml`); see `CONTRIBUTING.md`.
- Notifications, default pipeline stage names, duplicate-candidate prompts and
  the built-in email, job and document templates show in the viewer's language.

### Changed

- GitHub Releases now carry the full changelog section for their version,
  and `@tryjobs/cli` versions get their own `cli-vX.Y.Z` release with the CLI
  changelog. Earlier releases were updated to match.
- The README and documentation use the globally installed CLI
  (`npm install -g @tryjobs/cli`, then `tryjobs <command>`); `npx @tryjobs/cli`
  still works for one-off use.
- The first-run Home is quieter: no "Your workspace is ready" label, no icon
  on the primary button, and the optional AI card no longer uses a robot icon.
  The sparkle icon is gone from "For you today".
- The account menu shows the version the instance is actually running (read
  at request time) instead of the version baked in at build time, and hides
  "Organization settings" from members without settings access.

### Fixed

- The job editor form now uses the full width on narrow windows, scrolls from
  anywhere on the page, and no longer loads the live preview unless there is
  room to show it.
- MCP clients that publish a client metadata document listing grant types or
  response types the server does not issue (for example Claude and VS Code)
  can connect again. The document still has to include `authorization_code` and
  `code`.

## [0.4.0] - 2026-11-08

A release that makes a fresh installation usable without a mail provider, an AI
provider or any other external service, and gives candidates and recruiters
more ways to sign in. Contains two database migrations (`0165`, `0166`); run
`pnpm db:migrate` (the container image does it for you). The CLI is
`@tryjobs/cli` 0.7.0.

### Added

- Candidate portal sign-in methods. Owners and admins choose which ones are on
  in Settings → Candidate Portal: password, access code, magic link, OAuth
  (Google, GitHub, LinkedIn) and passkeys. A method is offered only when it is
  enabled and its requirements exist (magic link needs outgoing email, OAuth
  needs credentials), and at least one usable method always remains. New
  installations start with password and access code, which need nothing
  external; existing ones keep the methods they already used.
- Password accounts for candidates (scrypt, progressive lockout, session
  rotation), set up after proving access through a sign-in provider, magic link
  or a recruiter-issued access or password setup link. Unverified registration
  cannot reserve another person's email and gain access to future applications.
  Account recovery does not need email: one-time recovery
  codes shown once, and reset or access links a recruiter issues from the
  candidate's record. With email configured, candidates can also request a
  reset link.
- In-app candidate notifications for offers, so a candidate sees an offer in the
  portal even when email is off or fails.
- Permissions `candidates:reject`, `candidates:export` and `offers:decide`.
  Rejecting, deleting and exporting candidates are now separate permissions, and
  recording a candidate's answer to an offer is separate from approving it.
- Built-in roles `viewer`, `interviewer`, `coordinator` and `sourcer`.
- More AI providers: Groq, DeepSeek, Mistral, Together AI, Fireworks AI,
  Cerebras, Azure OpenAI, Ollama and a generic OpenAI-compatible provider.
- A searchable model picker fed by models.dev, with a bundled copy that works
  offline. Set `TRYJOBS_MODELS_DEV=0` to never contact it.
- API key scopes `jobs:publish`, `jobs:delete`, `applications:reject`,
  `applications:hire` and `offers:decide`. The older `*:write` scopes still
  cover them, so existing keys keep working.
- `TRYJOBS_ORG_NAME`: optional organization name that `tryjobs init` writes to
  `.env` and the onboarding wizard uses as the default.
- A telemetry collector (`apps/telemetry`) for the CLI's opt-in, anonymous
  install statistics.

### Changed

- Webhooks and the embed widget in Settings → Developers & API are redesigned:
  endpoint status, grouped events, signature verification examples, test
  events, delivery history, and an embed configurator with a live preview and
  copy-ready snippets.
- The job form preview follows what you edit, and shows the public page only
  once the job is published.
- The first-run dashboard has a welcome state with next steps, the setup
  checklist is aligned, and the onboarding wizard is shorter and every step is
  optional.
- TryJobs AI buttons, the chat launcher and its shortcut, command palette entries
  and AI panels stay hidden until an AI provider is configured and usable.
- The Gravatar setting sits under Identity on small screens.
- The custom AI endpoint now works: hosted providers accept their own host,
  OpenAI-compatible and Ollama accept any public https host, and local or LAN
  hosts need `TRYJOBS_ALLOW_LOCAL_LLM=1`. Errors explain which rule applied.
- The sign-in screens follow the device's light or dark mode instead of being
  forced to light.
- "Draft for me" in the job description is now "Insert outline".

### Fixed

- Published jobs keep the same readable-content requirements when edited in
  the dashboard or through the API. The API can publish jobs whose content is
  in sections, and empty HTML or nonbreaking spaces do not count as content.
- Saving Ollama with its default endpoint checks whether local connections
  are allowed before enabling AI.
- The fullscreen automation builder can open TryJobs AI when a provider is
  configured; it no longer reads an unavailable dashboard context.
- The bundled OpenAPI documents match the current contracts, including the
  finer API key scopes and title-only job drafts.
- A job could not be created on a new instance. Only the title is required; the
  description, education, keywords and a teammate are optional. Publishing a
  job still needs a description or at least one section, in the app and in the
  API.
- Revealing a field or adding a section in the job form scrolled the page and
  left it blank, and the preview left a large gap under the form.
- The embed widget never rendered because of a reference error in its loader.
- Connecting Claude or ChatGPT over MCP failed with an unknown application:
  automatic app registration is a separate switch from "any MCP app", the
  setting was read from a single workspace, the registration rate limit was too
  low for shared addresses, and the browser origins of claude.ai and chatgpt.com
  were refused. Errors now say what failed.
- Offers could not be sent without an email provider; they are now marked as
  sent and the recruiter shares the portal link.
- A failing confirmation email no longer fails an application that was already
  saved, and `skills` and `experienceYears` are stored.
- Bulk deleting candidates ignored a role's job assignment, a hiring manager
  received offer details, and a person's jobs listed deleted and unassigned jobs.
- Restoring or permanently deleting a job ignored a role's job assignment.
- The AI Model and API key fields were filled with the owner's email or a saved
  password by browser password managers. Secret fields now use a masked text
  input that password managers ignore.
- Forgot password said a link was sent when no email provider was configured.
- The three candidate OAuth callbacks always ended in a sign-in failure.
- The setup checklist and sample-data controls no longer break the card layout.

### Upgrade notes

- Run the database migrations. `0166` keeps custom roles working: roles with
  `candidates:edit` gain `candidates:reject`, roles with `offers:manage` or
  `offers:approve` gain `offers:decide`, and roles with `candidates:view` gain
  `candidates:export`. Remove `candidates:export` from roles that should not
  download candidate data.
- Hiring managers no longer export the candidate directory.
- Existing installations keep their `.env` and `compose.yaml`. To prefill the
  company name on a new deployment, set `TRYJOBS_ORG_NAME`.

## [0.3.3] - 2026-11-04

A patch release for TryJobs AI on OpenAI reasoning models and the public demo.
No database migrations.

### Fixed

- Chat follow-ups failed on OpenAI reasoning models (such as `gpt-6-*`) with
  "function_call was provided without its required 'reasoning' item": earlier
  turns now replay tool calls inline instead of as stored item references.
- AI scoring fell back to TryJobs's built-in rules on those models because
  `temperature` was sent to a model that rejects it.
- TryJobs AI cards (`presentUi`) no longer flicker while they stream: finished
  blocks stay on screen while the next one arrives.
- Replies follow the language of the latest message only.
- `tryjobs init` now writes a `compose.yaml` that forwards the `DEMO_*` settings
  and the database pool sizes; an empty `DEMO_CDN_URL` falls back to the CDN.

### Upgrade notes

- Existing CLI installations keep their `compose.yaml`. On a demo instance, add
  the `DEMO_*` lines to its `x-env` block by hand (see the generated template).

## [0.3.2] - 2026-11-04

A patch release for the public demo and scheduler reliability. No database
migrations.

### Fixed

- TryJobs AI was off in every demo visitor sandbox: sandboxes have their own
  workspace id, so the `DEMO_WORKSPACE_ID` pin rejected them. Live sandboxes now
  use the platform demo key, with the same per-IP and daily limits.
- `compose.yaml` did not pass `DEMO_AI_API_KEY`, `DEMO_AI_MODEL`,
  `DEMO_AI_DAILY_REQUEST_LIMIT`, `DEMO_SANDBOX_TTL_MINUTES` or
  `DEMO_SANDBOX_MAX_ACTIVE` to the containers, so setting them in `.env` had no
  effect.
- In demo mode the scheduler no longer runs `automations` and `domain-events`,
  which the demo refuses by design and which logged a failed run every few
  seconds. Normal installations are unchanged.
- Cron and mailbox-sync advisory locks now use small dedicated connection
  pools (`TRYJOBS_DB_LOCK_POOL_MAX`, default 20, and
  `TRYJOBS_DB_MAILBOX_LOCK_POOL_MAX`, default 4), forwarded by `compose.yaml`
  along with `TRYJOBS_DB_POOL_MAX`. Holding them on the main pool
  let enough overlapping jobs take every connection while their own queries
  waited for one.
- A demo visitor's entry purges at most three expired sandboxes before its own
  is created; the `demo-reset` cron still purges the full backlog.

### Changed

- The demo seed includes AI evaluations for most applications, so scores and
  recommendations show on first load. Two new applicants stay unscored so
  visitors can try scoring.

### Upgrade notes

- Demo instances: set `DEMO_WORKSPACE_ID` to the demo template workspace id.
  Without it `demo-reset` refuses to run (HTTP 503) and never purges expired
  sandboxes.

## [0.3.1] - 2026-11-01

A patch release with fixes for the public demo, career page polish and a
mobile layout pass. No database migrations.

### Fixed

- Signing failed on the server with `DOMMatrix is not defined`; pdfjs now loads
  without it.
- Settings pages no longer grow wider than a phone screen; the settings tabs
  scroll inside their own row.
- Grids, dialogs and popovers across the app fit 360px screens, menus that only
  appeared on hover are visible on touch, and inputs use 16px on phones so iOS
  does not zoom.

### Changed

- Career page templates: restrained motion on job lists and buttons (respects
  reduced motion), a redesigned Showcase hero, and distinct colors per template
  in the picker. Join shows its headline by default and the full intro.
- The demo seeds two signable sample documents (an NDA and an offer letter) and
  sample legal pages, shown only in demo mode and only where a workspace has
  written none.

## [0.3.0] - 2026-11-01

A feature release: a redesigned product, an MCP server so AI agents can work in
TryJobs, an in-app updater, native e-signature and document generation, and a
rebuilt career page builder. **It contains database migrations
(`0159`–`0164`) and a few behavior changes.** Read
[the upgrade notes](https://docs.tryjobs.dev/operations/upgrade-notes#upgrading-to-0-3-0) before upgrading an
existing installation. All migrations are additive.

### Added

- **A new look.** A lime and Instrument Sans design system with a pill header,
  a "+" create menu, redesigned People, Hiring, Work, Reports and More pages,
  unified dialogs, confirmations and toasts, a candidate header with a decision
  bar, restrained motion, and loading skeletons that match every redesigned
  page.
- **AI agents over MCP.** TryJobs serves a Model Context Protocol endpoint at
  `/mcp` with a built-in OAuth 2.1 authorization server (PKCE, dynamic client
  registration, client metadata documents, short-lived rotating tokens, a
  consent screen). Claude, ChatGPT, Cursor, VS Code and other clients connect
  from **Settings → AI agents** and act with the connecting person's own role,
  scope and permissions through more than 200 tools across candidates, jobs,
  messages, interviews, offers, documents, tasks, reports, automations and
  settings. Read and write scopes are separate, every call is audited and rate
  limited, and a workspace can switch MCP off, restrict it to known clients,
  and revoke any connection. See [Connect AI agents](apps/docs/developers/mcp.mdx)
  and [ADR-007](docs/decisions/ADR-007-mcp-server-architecture.md).
- **`mcp:use` and `mcp:manage` permissions.** `mcp:use` lets a member connect
  an agent; `mcp:manage` controls the workspace policy and all connections.
  Owners, admins, recruiters and hiring managers hold `mcp:use` by default;
  owners and admins hold `mcp:manage`.
- **Update from the app.** **Settings → Updates** shows the running and latest
  stable version with release notes, installs an update on request, and can
  install patch or minor releases automatically inside a window you choose. The
  web container never gets Docker access: a host updater
  (`tryjobs updater install-service`) carries out the request, backs up first,
  and rolls back if the update fails. `TRYJOBS_DISABLE_UPDATE_CHECK` turns the
  release check off for air-gapped hosts.
- **Career page builder.** A rebuilt builder with a true-width device preview,
  an unsaved-changes guard, avatar uploads for gallery and testimonials, CTA
  and "How we hire" editors, value icons, per-template controls, contrast
  warnings with a one-click fix, field-level validation, Live and Unpublished
  states and Cmd+S. New **Showcase** template, and polished existing templates
  with accessible contrast, sanitized rich text and consistent type. Playful
  keeps its original look.
- **Candidate portal redesign.** Applications show a stage progress rail, the
  next step the candidate needs to take, interviews with add-to-calendar, a
  clearer activity timeline, empty states and footer.
- **Recruiting inbox redesign.** A unified conversation list with filters, a
  thread reader with candidate context, an actions panel, a faster new-thread
  composer with templates, and a rebuilt mail composer.
- **Documents and native e-signature.** Generate a document from a template for
  a candidate; a rebuilt document page with one state-driven primary action,
  per-signer status (remind, copy link, void with an impact warning, signed
  copy and certificate), versions with per-version downloads, a readable
  timeline, and a hub with sorting, status filters and drop-to-upload. The
  signer experience is branded and works on a phone, with an explicit consent
  step stamped by the server, decline with a reason, a signed-copy receipt by
  email, OTP resend, and date fields that default to today. Preparing a
  document or an offer for signature is one signer-first dialog.
- **Rejection reasons.** A per-workspace reason catalog (seven defaults),
  an internal note, and control over whether and how the rejection email is
  sent, from every reject entry point.
- **Review queue.** `/dashboard/candidates?queue=review` lists the reviews
  waiting on you; the candidate pager follows the list you came from and
  advances automatically in queue mode.
- **TryJobs AI.** A redesigned panel, an always-visible launcher, brandable
  assistant name, rich answer blocks, and keyboard shortcuts.
- **Command line.** `@tryjobs/cli` **0.6.0**: `tryjobs status`, grouped help,
  typo suggestions, an opt-in global install, and `tryjobs updater`. See
  [the CLI changelog](tooling/tryjobs/CHANGELOG.md).

### Changed

- **TryJobs AI uses far fewer tokens.** Tool routing, a cacheable system prompt
  and compacted history cut a full turn from about 225,000 to about 27,000
  prompt tokens in our measurement, with sharper answers: no narration between
  tool calls, one reply after the last tool.
- **AI scoring is evidence-backed.** Quotes are verified against the resume and
  answers and dropped when they cannot be found; a job's candidates share one
  published rubric; the resume and answers are passed to the model as delimited
  data; names and locations stay out of the prompt. Scores that the model
  returns malformed are salvaged instead of falling back to rules, the card says
  when rules were used, and bulk scoring no longer re-scores the same
  applications.
- **Rejecting asks for a reason.** The reject dialog requires one. REST and AI
  callers that omit it record "Other" and keep sending the email.
- **E-signature reminders** are measured from the current signer's invite and
  follow workspace settings (default: every 3 days, at most 3 reminders).
  Earlier signing links keep working after a re-invite, and a void keeps
  signatures already given.
- The TryJobs AI launcher and notifications share one bottom surface.

### Fixed

- PDF resumes lose no line breaks, so the rules parser finds roles, education
  and skills again. Cyrillic, CJK and Arabic resumes are legible, file types are
  checked by content, extraction has a timeout and a page cap, and dates such as
  `03/2020 - 05/2022` and English, Spanish, Portuguese, French and German month
  names parse. Duplicate detection ignores accents and uses phone and LinkedIn.
- AI evaluations keep their own criteria and verified coverage instead of the
  rules engine's, and the gap count no longer pushes a good score down a band.
- Pipeline ranking compares the real rules version.
- iOS format detection no longer breaks hydration on candidate pages.
- TryJobs works over plain HTTP on a LAN (development) without crypto-only APIs.
- Dropping a card on Reject on the board asks for the reason.
- The Refer trigger on a candidate profile renders on the client.
- Home counts and links reflect the real data.

### Security

- The MCP server and its OAuth endpoints are rate limited, accept only
  audience-bound tokens that are stored as hashes, validate redirect URIs,
  refuse cross-origin browser calls unless allowed, and re-check membership,
  `mcp:use` and the user's current permissions on every call.
- The in-app updater cannot be used to install an arbitrary version: the host
  updater re-reads the stable channel and the web app never receives Docker
  access. Its token is derived from `CRON_SECRET` and never leaves the host.
- Signing links and OTP verification were hardened (server-stamped consent,
  rotated tokens remembered, per-signer expiry).
- With local storage, `/uploads/*` serves only public images and logos.
  Signed PDFs, offer letters, saved signatures, documents and resumes were
  reachable by URL alone; they now go only through their permission-checked
  routes.
- The realtime stream sends event names only, so members no longer receive
  candidate data outside their role.
- Candidate portal sign-in with Google or LinkedIn requires a verified email.
- The login page redirects only to same-origin paths after sign-in.
- Mailbox attachment downloads respect the member's thread scope.
- The SSRF guard also blocks private addresses written as NAT64 or 6to4.
- Anonymous JSON endpoints cap the request body size, and the metrics token
  is compared in constant time.
- Interview sync retries run only on the server and are no longer exposed as
  server actions.
- Dependency overrides for `tar`, `follow-redirects`, `brace-expansion` and
  `fast-copy`.

### Migrations

`0159`–`0164` add rejection reasons and the application rejection columns
(`0159`); the signer experience, signing consent and reminder columns, with a
backfill of invite timestamps (`0160`; documents signed before 0.3.0 keep no
consent timestamp, because none was recorded); an envelope-to-document
reference with a backfill (`0161`); a `date` signature field type (`0162`); the
in-app updater tables (`0163`); and MCP clients, grants, tokens, codes and
workspace settings (`0164`). They are additive and safe on a live 0.2.4
installation. `0162` widens an existing `CHECK` constraint. Rolling back to the
0.2.4 image after using documents with date fields is not supported without
restoring a backup.

### Operators

- New optional variables: `TRYJOBS_RELEASE_MANIFEST_URL`,
  `TRYJOBS_DISABLE_UPDATE_CHECK`, `MCP_ALLOWED_ORIGINS`. Existing installations
  must add them to their `compose.yaml` to use them; see the upgrade notes.
- The optional DocuSeal service is pinned to `3.3.4` (`TRYJOBS_DOCUSEAL_VERSION`)
  instead of `latest`.
- The `Caddyfile` limits request bodies to 30 MB and no longer compresses or
  buffers `/mcp`. Installations that keep their own proxy configuration must
  do the same.
- With local storage, links that pointed straight at a document, offer letter
  or signature under `/uploads/` stop working. Use the links TryJobs shows in the
  app instead.

## [0.2.4] - 2026-10-30

A feature release that makes the hiring pipeline, reports, search, email and
role-based access trustworthy. **It contains database migrations
(`0153`–`0158`) and a few deliberate behavior changes.** Read
[the upgrade notes](https://docs.tryjobs.dev/operations/upgrade-notes#upgrading-to-0-2-4) before upgrading an
existing installation.

### Added

- **Stage kinds and a complete stage lifecycle.** Every pipeline stage now has
  an explicit kind (applied, screening, interview, offer, hired, rejected,
  withdrawn or custom) instead of being recognised by its name. Stages can be
  renamed freely, and added, reordered, reclassified, merged into another
  stage and archived from a new stage editor on the board and the job page.
  Archiving keeps history and never loses an application. The same operations
  are available over REST (`/api/v1/jobs/{id}/stages`).
- **Canonical hiring metrics.** Reports, the dashboard and the API now share
  one definition of hires, time to hire, offer acceptance and the funnel, dated
  by the transition into the hired stage and bucketed in the workspace time
  zone. Diversity figures are suppressed below five people.
- **Search v2.** The command palette searches candidates, jobs, applications,
  tasks and interviews with partial and multi-word matching, respects each
  user's permissions and role scope, remembers recent results on the device and
  explains empty and loading states.
- **Reliable email.** An accepted message is never sent twice; unknown SMTP
  outcomes are surfaced instead of retried blindly; every outbound email has a
  durable event key so legitimate repeats are delivered and retries are not;
  the delivery log explains failures and supports retry; interview emails keep
  the correct time zone, including across daylight-saving changes.
- **Integration health.** Google Calendar, Outlook, Zoom, Slack, Telegram,
  DocuSeal and other connections report connected, degraded or needs-reconnect
  from real provider responses, with credentials and personal data kept out of
  stored errors and logs. The panels and meeting-provider choice follow that
  state.
- **A guided first hour.** A setup checklist, removable sample data that never
  deletes real records, and a seed guard that refuses to wipe a populated
  workspace.
- **Dark mode that follows the system** without a flash of the wrong theme,
  with readable portal, upload and public job surfaces; a keyboard-operable
  account menu; restored focus indicators; announced form errors; shared empty
  states, status pills and motion tokens that respect reduced motion.
- **AI anonymization covers chat.** With anonymization on, TryJobs AI chat tool
  results are redacted before they reach the model (names, contact details and
  identifying free text), in addition to scoring and evaluation prompts.
- Workspace setting to show Gravatar pictures (off by default).
- `dsar:manage` now controls consent and audit-log exports.
- API authorization documentation (`Developers → API authorization`).

### Changed

- **Gravatar is opt-in.** New and existing workspaces no longer request
  Gravatar pictures until an administrator turns the setting on in Settings.
- **Consent report and audit-log exports require `dsar:manage`** (audit-log
  export also requires `security:manage`) instead of the owner/admin role.
  Owners and admins keep access; the default recruiter role also holds
  `dsar:manage`; custom roles gain it only when granted.
- Roles limited to specific jobs, departments or regions now see only in-scope
  data everywhere (board, jobs, interviews, talent pool, inbox, tasks, candidate
  profiles, AI tools). Reports are not available to such roles yet; scheduled
  reports run only while their creator still has unrestricted reports access.
- Search recents are stored per user and workspace (id, name and link only),
  expire after 30 days and are cleared on sign-out.
- Publishable (browser) API keys can only create applications; moving,
  rejecting or hiring requires a secret key. Creating an API key now requires
  the creator to hold the permissions behind each requested scope.
- A hire withdraws the candidate's other applications through the normal
  withdrawal path (stage history, events and webhooks), including hires from
  native e-signature.
- Migrations take a bounded lock wait (`TRYJOBS_MIGRATION_LOCK_TIMEOUT_MS`,
  default 30000 ms; `0` disables).

### Fixed

- The integration health API no longer returns the DocuSeal webhook secret.
- Hires created through offer acceptance now carry stage history, so they are
  counted in reports.
- Daylight-saving day boundaries, monthly report schedules and diversity
  thresholds in reports.
- Race conditions between archiving, moving and re-classifying stages.
- Existing members are no longer sent through onboarding from the root page.
- Many smaller defects found by independent review; see the upgrade notes.

### Security

- Closed several cases where role-scoped users could read or modify data
  outside their scope (including documents and their attachments, notes, tags,
  bulk email, tasks, offers, trash and automation steps), and the publishable-key hire/reject/move path above.
- Search no longer logs query text, and AI tool results are redacted when
  anonymization is on.

### Migrations

`0153`–`0158` add stage kind and archive columns with a guarded backfill,
integration health, sample data tracking, checklist state, workspace time zone,
guarded `pg_trgm` search indexes (skipped with a notice where the extension is
not available), a database guard that refuses placing an application in an
archived stage, and `workspace_settings.gravatar_enabled`. They are additive and
safe to run on a live installation of 0.2.x; rolling back to a 0.2.x image
after archiving stages is not supported.

## [0.2.3] - 2026-10-29

A compatible release focused on the public demo. No database migration is
required. Operators of the public demo may set two optional variables,
`DEMO_SANDBOX_TTL_MINUTES` and `DEMO_SANDBOX_MAX_ACTIVE`; normal installations
are unaffected.

### Added

- Per-visitor demo sandboxes. Entering the demo now provisions a private
  account and a private copy of the sample workspace that expires after a few
  hours (default 4, at most 40 alive at once), so visitors can change anything
  they are allowed to without affecting anyone else.
- A style picker on the demo landing page. Visitors preview the four
  career-page templates in place and open their sandbox with the one they chose.
- Inside a sandbox, visitors can edit and publish the careers page, edit board
  branding, manage custom roles, and change seeded teammates' roles and access.
  The public sandbox board shows a "demo sandbox preview" label and is never
  indexed by search engines.

### Changed

- The demo entry page and its brand panel describe the sandbox, and no longer
  suggest that automations can be built and executed in the demo.
- `/api/demo/enter` is rate limited more tightly (3 per minute and 12 per hour
  per IP) because each entry seeds a workspace.
- The root site of a demo instance uses `DEMO_WORKSPACE_ID` when set instead of
  assuming the oldest workspace is the public one.
- `demo-reset` also deletes expired sandboxes.

### Fixed

- Demo sandbox cleanup deletes exactly the account minted for the sandbox and
  its sessions, never a shared seeded teammate, and removes uploaded files from
  S3-compatible storage as well as local disk.
- Concurrent demo entries can no longer exceed `DEMO_SANDBOX_MAX_ACTIVE`.

### Security

- Demo sessions are only valid while they point at a live sandbox, enforced in
  the shared workspace resolver used by every page, action and API route, so an
  expired sandbox or an old shared-account cookie cannot keep writing.
- Update `better-auth` and `@better-auth/sso` to 1.7.7, which fixes advisories
  covering OAuth state reuse as a magic link, OAuth proxy account takeover, and
  device login approval.
- Identity, credential, integration, API-key and outbound-delivery actions stay
  disabled in the demo. Dashboard sessions that do not point at a live sandbox,
  such as cookies from the old shared account, are redirected to the entry page.

## [0.2.2] - 2026-10-27

A compatible release focused on verification, recovery, and daily recruiting
workflows. No database migration or new runtime configuration is required.

### Changed

- Require the complete browser E2E suite, documentation validation, link and
  accessibility checks, and a disposable CLI backup/restore drill in CI. Tagged
  releases run these same checks before publishing.
- Block HIGH and CRITICAL image vulnerabilities, including unfixed findings,
  in CI and before publication. No severity exception is configured.
- Build and run the container image on `node:22-alpine` instead of
  `node:22-bookworm-slim`. The runtime only needs Node, and the Debian base
  carried 57 unfixed HIGH and CRITICAL OS findings. Native modules such as
  Sharp are installed for musl in the build stage.

### Fixed

- Include the PDF.js browser module and worker in standalone images so the
  native signature-field editor can load PDFs in production.
- Selecting an empty calendar day now opens its agenda with scheduling guidance.
- Candidate rows no longer add an interactive container around the profile
  link, selection checkbox, and action menu. Pressing Enter on a row's checkbox
  or action menu no longer opens the candidate profile. Open a profile from the
  candidate name, which retains keyboard focus; clicking elsewhere in the row no
  longer navigates.
- The candidates All tab and result summary count every matching candidate,
  not only the current page, and use the singular form for one result.
- Candidate and job search fields have accessible names, and the public
  application phone field supports browser autofill.
- Pipeline bulk selection explicitly identifies the visible results it affects.
- Empty reports link to the pipeline, candidates, or jobs when the user's
  permissions allow it, and explain when time-to-hire data becomes available.

### Security

- Update Next.js, DOMPurify, Nodemailer, Sharp, validation and integration
  dependencies to patched releases, with a regenerated lockfile and no audit
  suppression. Keep Zod overrides within its existing major version.
  Nodemailer moves from major 9 to 10, and an override applies 10.1.4 to the
  mailbox dependencies (`imapflow`, `mailparser`) as well.

The release manifest and embedded CLI metadata continue to identify the last
published image until the release workflow publishes and records the new digest.

## [0.2.1] - 2026-09-29

A patch release focused on the public demo: a working entry redirect, a
tidier first impression, a platform-funded TryJobs AI with spend limits, and a
tighter lockdown. It also ships image normalization for uploads and a static
Automations tour. No migrations.

### Added

- TryJobs AI in the public demo. When `DEMO_MODE=true` and `DEMO_AI_API_KEY` is
  set, AI resolves from the environment (`DEMO_AI_MODEL`, default
  `gpt-6-luna`) instead of the workspace key the reseed wipes. Nothing reads
  these variables outside demo mode.
- Demo AI budgets on the existing `rate_limit_buckets` table, so restarts do
  not reset them: 6 chat requests per minute and 60 per day per IP, plus an
  instance-wide daily ceiling (`DEMO_AI_DAILY_REQUEST_LIMIT`, default 300).
  Chat spends a slot per turn only after the request passes validation and the
  other limits. Once exhausted, chat says so and every other AI surface falls
  back to its non-AI path.
- The demo seed assigns tasks to the demo account and to every teammate, linked
  to real candidates, jobs, and applications, so Home's "My tasks" is populated.
- Image normalization for uploaded logos and images (`/api/storage/image`,
  `/api/storage/image/normalize`, `/api/public/v1/image/normalize`): input is
  converted to PNG/WebP with pixel and dimension limits, and logo padding is
  trimmed.
- A static Automations page for the demo that mirrors the real manager layout
  with sample recipes and no workspace reads or builder links.

### Changed

- Inbox opens the most recent conversation by default, and selecting a person
  with a single conversation opens it directly instead of a one-row list.
- The jobs list shows "N candidates" inline and draws the active share inside
  the volume bar, replacing the separate "Candidates · N active" line.
- In demo mode, Home hides "Recommended next steps" and Inbox hides the "not
  connected" email banners, since setup is locked there.
- Demo chat runs with a smaller step and output budget and a system note, and
  drops automation, outbound-email, and bulk-scoring tools.
- Chat errors show the server's message instead of a raw JSON body.
- `/enter` copy no longer uses em dashes.
- The profile menu's "Star on GitHub" badge shows the release version from the
  root `package.json`, inlined at build time, instead of a hardcoded `v0.1.0`.

### Fixed

- The Postgres rate limiter (`RATE_LIMIT_STORE=database` and the demo AI
  budgets) now counts with a single atomic upsert. Concurrent first hits of a
  window could each be admitted while only one was recorded.
- `/enter` redirected to `http://0.0.0.0:<port>/dashboard` behind a reverse
  proxy after the Turnstile check. Both redirects now use the configured public
  origin.

### Security

- Demo lockdown now also covers onboarding profile and branding writes, the
  workspace 2FA policy, mail unification, workspace name, logo and board
  branding, the public career page, legal and retention settings, and the
  external ATS importers (Greenhouse, Workable, Ashby, Lever, Join).
- The demo reseed resets `require2fa`, `mailUnificationEnabled`,
  `acquisitionSource`, the owner's `onboardingRole`, and forces AI auto-score
  and duplicate checks off.
- Confirming a demo-blocked agent write tool is refused server-side, even if
  the call is crafted by hand.
- Public job applications on a demo instance parse resumes without AI, so
  anonymous traffic cannot spend the demo key.
- `fast-uri` is pinned to 3.1.7 (GHSA-qw65-cvwx-89v3, GHSA-58mr-gqgx-xq4g).
- Image normalization never deletes the source when conversion fails. The public
  normalize route only accepts keys from the public apply upload area and
  consumes that temporary upload, so a key cannot be resubmitted to pile up
  copies. `/api/storage/image/normalize` accepts workspace sessions only.

### Upgrading

No migrations. Demo instances only: to enable TryJobs AI, set `DEMO_AI_API_KEY`
(a restricted OpenAI key with Responses and Embeddings write access, in a
project with a hard monthly budget) and optionally `DEMO_AI_MODEL` and
`DEMO_AI_DAILY_REQUEST_LIMIT`, then restart. Run `pnpm db:seed:demo`, or wait
for the next scheduled reset, to load the new demo tasks.

## [0.2.0] - 2026-09-25

The public demo, a deterministic candidate evaluator, a rebuilt automation
runtime, and native multi-signer e-sign. This release adds nine migrations, four
of which rewrite existing rows — read "Upgrading" at the end of this section
before you start.

### Added

#### Demo

- A public demo built on a preconfigured Syntrix workspace, entered through a
  new `/enter` flow, seeded with jobs, candidates, activity, branding, and
  career page configuration.
- Demo lockdown: sensitive mutations are refused, external egress becomes a
  no-op so nothing reaches a real provider, and a reset flow restores the
  workspace to its intended state.
- Demo-aware navigation, session handling, and a one-per-browser notice in the
  Dynamic Island.

#### TryJobs Algorithm v4

- A deterministic candidate evaluation engine that scores candidates against
  job requirements and structured criteria without calling an AI provider. The
  same candidate and criteria produce the same result.
- Structured scorecards with criterion-level results and supporting evidence,
  knockout criteria, evaluation gates, and snapshot metadata that preserves the
  context each evaluation used.
- Wired into application auto-scoring and the existing evaluation workflows.

#### Automations

- A new workflow runtime: run admission, scheduling, execution policies, leases,
  due-run handling, simulation, permissions, and run recovery.
- Cron and webhook triggers, with a dedicated webhook ingress for workflows.
- Workflow definition and versioning, plan compilation, and resource resolution.
- Anti-loop protection and run admission controls.
- Pending approvals and approval policies.
- A far larger builder: validation, workflow outline, dry runs, run timelines,
  save states, and additional editing tools.
- TryJobs AI automation proposals.

#### Documents and native e-sign

- Document template management and editing, and document generation from
  workflows.
- Document actions inside Automations, with signature recipient configuration
  for automated workflows.
- Native multi-signer signing, vector signatures, saved signature improvements,
  and better field placement and PDF rendering.
- Candidate-facing and public signing flows, signing reminders, and document
  expiration handling.

### Changed

- Stable version tags publish `ghcr.io/llypedev/tryjobs:<version>` and move
  `ghcr.io/llypedev/tryjobs:latest` to that same digest. Prerelease tags publish
  only their own version tag.
- Pushes to `main` no longer publish an image.
- `:latest` and the release manifest that `tryjobs update` reads only ever move
  forward, and which version owns them is recomputed under a lock at the moment
  they are written. Deciding it before the image build left a stale answer that
  a 40-minute build could invalidate, so two releases tagged close together
  could settle on the older one. Tagging a support patch on an older line leaves
  both untouched; install it with `--to`.
- The container image is built and scanned before it is pushed. A blocking
  vulnerability now keeps the image out of the registry instead of only
  skipping the release that announces it.
- The tagged commit is linted, typechecked, built, and tested before anything
  is published. Tags previously bypassed CI entirely.
- The GitHub Release is published after the release manifest lands on `main`,
  so the notes never tell an operator to run `tryjobs update` for a version the
  manifest cannot yet serve.
- Database connections are bounded and time-limited. The pool defaults to 10
  connections per process, drops idle connections after 30s, fails fast after
  10s when the database is unreachable, and recycles connections every 30
  minutes. Override with `TRYJOBS_DB_POOL_MAX`, `TRYJOBS_DB_IDLE_TIMEOUT`,
  `TRYJOBS_DB_CONNECT_TIMEOUT`, and `TRYJOBS_DB_MAX_LIFETIME`. A small managed
  Postgres plan previously ran out of connections with no way to size the pool.
- Upgraded `next` to `16.3.5` and `sharp` to `0.35.4`. A production dependency
  audit no longer reports the high and critical findings it did before.

### Fixed

- Migrations take a Postgres advisory lock. Two instances migrating at once —
  a rolling deploy, an init container per replica, or an overlapping redeploy —
  previously ran the same DDL concurrently with no coordination. The second
  process now waits, applies nothing, and exits cleanly.
- Passkey login issues a usable session. The route wrote the raw session token
  into the cookie, but Better Auth only accepts a signed one, so a successful
  WebAuthn assertion still landed back on the login page.
- `db:verify-migrations` accepts migrations that have not been applied yet. It
  required the journal and the database to match exactly, which made the
  prescribed pre-upgrade check fail precisely when there was something to
  upgrade. The applied history is still verified hash by hash, and a database
  ahead of the checkout is still an error.
- Magic-link login is only offered when it can actually deliver. An SMTP host
  without a port advertised the method while the mail transport refused to
  build, leaving a workspace that allows only magic link with no way in.
- The release workflow can publish its GitHub Release at all. It ran `gh`
  without a checkout and without `GH_REPO`, so every release would have failed
  to resolve the repository.
- The release commit is rebased and retried if `main` moved while the image was
  building. A single rejected push previously left the image published and the
  manifest stale, which pinned `tryjobs update` to the previous version.
- The release refuses to sync deployment assets when the tag is not on `main`,
  rather than generating them from templates that were never released.
- The `.next` build cache is no longer shared between architectures in a
  multi-platform build, which mixed amd64 and arm64 artifacts in one cache.
- Auth submit buttons and the AI provider tool adapter no longer break
  `tsc --noEmit`.

### Security

- Demo mode cannot mutate sensitive state or reach an external provider.
- Automation effects are gated behind workspace pause, and reservations and
  provider capacity are claimed atomically.
- Workflow approval requires an independent approver.

### Upgrading

This release adds nine migrations, `0143` through `0151`. Four of them change
existing rows, so **take a backup first** — `tryjobs update` writes one before it
starts.

- `0143` deletes duplicate `member` rows before adding a unique index on
  `(organization_id, user_id)`. It keeps `status = 'active'` first, then the most
  recently updated. A workspace where the same user was somehow a member twice
  with different roles keeps one of them.
- `0144` withdraws duplicate draft and sent offers for the same application, and
  deletes duplicate `scorecards`, keeping the newest per
  `(workspace, application, author, stage)`. If two evaluators' rows collapsed
  into one tuple, the older scorecard and its comments are gone.
- `0144` and `0149` then add partial unique indexes on `offers`, `applications`,
  `candidates`, and `scorecards`. If existing data still violates them after the
  deduplication above, the migration fails and the whole upgrade rolls back —
  nothing is half-applied, but the upgrade does not complete.
- `0150` adds the refund receipt table, which the automation cleanup now prunes.

If you are coming from the published `0.1.0-beta.2` image rather than from
`main`, you also pick up everything between `0069` and `0142`. That range
includes `0097`, which removes the DocuSign integration: the
`docusign_webhook_events` table, every stored DocuSign credential, and
`offers.docusign_envelope_id`. Native e-sign replaces it. Export what you need
before upgrading.

Migrations run in a single transaction, so a failure rolls back cleanly, but the
upgrade holds locks until it commits. On managed Postgres, check that
`statement_timeout` and `idle_in_transaction_session_timeout` are high enough to
let it finish.

[Unreleased]: https://github.com/llypeDev/TryJobs/compare/v0.16.0...HEAD
[0.16.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.16.0
[0.15.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.15.0
[0.14.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.14.0
[0.13.1]: https://github.com/llypeDev/TryJobs/releases/tag/v0.13.1
[0.13.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.13.0
[0.12.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.12.0
[0.11.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.11.0
[0.10.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.10.0
[0.9.1]: https://github.com/llypeDev/TryJobs/releases/tag/v0.9.1
[0.9.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.9.0
[0.8.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.8.0
[0.7.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.7.0
[0.6.2]: https://github.com/llypeDev/TryJobs/releases/tag/v0.6.2
[0.6.1]: https://github.com/llypeDev/TryJobs/releases/tag/v0.6.1
[0.6.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.6.0
[0.5.3]: https://github.com/llypeDev/TryJobs/releases/tag/v0.5.3
[0.5.2]: https://github.com/llypeDev/TryJobs/releases/tag/v0.5.2
[0.5.1]: https://github.com/llypeDev/TryJobs/releases/tag/v0.5.1
[0.5.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.5.0
[0.4.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.4.0
[0.3.3]: https://github.com/llypeDev/TryJobs/releases/tag/v0.3.3
[0.3.2]: https://github.com/llypeDev/TryJobs/releases/tag/v0.3.2
[0.3.1]: https://github.com/llypeDev/TryJobs/releases/tag/v0.3.1
[0.3.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.3.0
[0.2.4]: https://github.com/llypeDev/TryJobs/releases/tag/v0.2.4
[0.2.3]: https://github.com/llypeDev/TryJobs/releases/tag/v0.2.3
[0.2.2]: https://github.com/llypeDev/TryJobs/releases/tag/v0.2.2
[0.2.1]: https://github.com/llypeDev/TryJobs/releases/tag/v0.2.1
[0.2.0]: https://github.com/llypeDev/TryJobs/releases/tag/v0.2.0
