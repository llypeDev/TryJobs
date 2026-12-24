import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// Not from ./test-fixtures: the client address it adds to every request is a
// header another site may not send, and the browser would block the calls.
import { expect, test } from "@playwright/test";
import { asc, eq } from "drizzle-orm";

import {
  applicationAnswers,
  applicationQuestions,
  candidateFiles,
  candidates,
  createDatabaseClient,
  defaultStageRows,
  jobStages,
  jobs,
  organization,
  workspaceSettings,
} from "@tryjobs/db";

import { buildCustomFormSnippet } from "../src/features/developers/embed-snippets";
import { E2E_BASE_URL, E2E_DATABASE_URL, FIXTURE } from "./constants";

const tag = randomUUID().slice(0, 8);
const workspaceId = `e2e-apply-example-${tag}`;
const { db, sql } = createDatabaseClient(E2E_DATABASE_URL);

let site: Server;
let siteUrl: string;

type Question = {
  id: string;
  label: string;
  type: string;
  required: boolean;
  options?: string[];
  description?: string;
};

/** A published job. Whatever `applicationConfig` leaves out gets the product's defaults. */
async function addJob(applicationConfig: { questions?: Question[]; sections?: object }) {
  const id = randomUUID();
  const slug = `job-${id.slice(0, 8)}`;
  await db.insert(jobs).values({
    id,
    workspaceId,
    title: "Support Analyst",
    slug,
    employmentType: "full_time",
    workplaceType: "remote",
    description: "Synthetic job.",
    applicationConfig,
    status: "open",
    publishedAt: new Date(),
    createdById: FIXTURE.recruiterId,
  });
  await db.insert(jobStages).values(defaultStageRows({ workspaceId, jobId: id }));
  const questions = applicationConfig.questions ?? [];
  if (questions.length > 0) {
    await db.insert(applicationQuestions).values(
      questions.map(({ id: key, label, type, required, options }, order) => ({
        workspaceId,
        jobId: id,
        key,
        label,
        type,
        required,
        options,
        order,
      })),
    );
  }
  return slug;
}

// The form example of Settings → Developers, pasted as it is into another
// site. It has its own workspace, so the hiring stories never see its data.
test.describe("build-your-own form example", () => {
  test.beforeAll(async () => {
    await db.insert(organization).values({
      id: workspaceId,
      name: "TryJobs E2E Example",
      slug: workspaceId,
      createdAt: new Date(),
    });
    await db.insert(workspaceSettings).values({
      organizationId: workspaceId,
      careerPageConfig: { language: "en" },
      consentCheckboxText: "I agree to the example privacy terms.",
      legalConfigured: true,
    });

    site = createServer((request, response) => {
      const jobSlug = new URL(request.url ?? "/", "http://site.test").pathname.slice(1);
      const example = buildCustomFormSnippet({
        appUrl: E2E_BASE_URL,
        workspaceSlug: workspaceId,
        jobSlug,
        siteText: { roleUnavailable: "Not available", unsupportedResume: "Unsupported" },
        comments: { slug: "", calls: "", resume: "", fullForm: "", errors: "", consent: "" },
      });
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(`<!doctype html><html lang="en"><title>Careers</title><body>${example}</body></html>`);
    });
    await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
    siteUrl = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  });

  test.afterAll(async () => {
    await new Promise((resolve) => site.close(resolve));
    await db.delete(organization).where(eq(organization.id, workspaceId));
    await sql.end({ timeout: 1 });
  });

  test("takes an application for a job with the default settings", async ({ page }) => {
    const slug = await addJob({
      questions: [
        { id: "why-us", label: "Why this role?", type: "textarea", required: true },
        { id: "shift", label: "Preferred shift", type: "select", required: true, options: ["Day", "Night"] },
        // Same name as a standard field: the two answers must not mix.
        { id: "phone", label: "Emergency phone", type: "text", required: false },
        {
          id: "background-check",
          label: "Background check",
          type: "consent",
          required: true,
          description: "I agree to a background check.",
        },
      ],
    });
    await page.goto(`${siteUrl}/${slug}`);

    await page.getByLabel("First name").fill("Ada");
    await page.getByLabel("Last name").fill("Example");
    await page.getByLabel("Email").fill(`${tag}@example.test`);
    await page.getByLabel("Phone", { exact: true }).fill("+1 555 0100");
    await page.getByLabel("Resume *").setInputFiles({
      name: "resume.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%%EOF"),
    });
    await page.getByLabel("LinkedIn").fill("http://linkedin.example.test/ada");
    await page.getByLabel("Why this role?").fill("Because of the team.");
    await page.getByLabel("Preferred shift").selectOption("Night");
    await page.getByLabel("Emergency phone").fill("+1 555 0199");
    await page.getByLabel("I agree to a background check.").check();
    await page.getByLabel("I agree to the example privacy terms.").check();

    // What the API refuses is shown on the field it is about.
    const submit = page.getByRole("button", { name: "Submit application" });
    const linkedin = page.getByLabel("LinkedIn");
    await submit.click();
    const status = page.getByRole("status");
    await expect(status).toHaveText("Check the highlighted fields and try again.", { timeout: 30_000 });
    expect(await linkedin.evaluate((input: HTMLInputElement) => input.validationMessage)).toMatch(/https/);

    await linkedin.fill("https://linkedin.example.test/ada");
    await submit.click();
    await expect(status).toHaveText("Application received", { timeout: 30_000 });

    const [candidate] = await db
      .select()
      .from(candidates)
      .where(eq(candidates.workspaceId, workspaceId));
    expect(candidate).toMatchObject({
      firstName: "Ada",
      email: `${tag}@example.test`,
      phone: "+1 555 0100",
      linkedinUrl: "https://linkedin.example.test/ada",
    });
    const files = await db
      .select({ name: candidateFiles.fileName })
      .from(candidateFiles)
      .where(eq(candidateFiles.candidateId, candidate!.id));
    expect(files).toEqual([{ name: "resume.pdf" }]);
    const answers = await db
      .select({ question: applicationAnswers.questionLabel, answer: applicationAnswers.answer })
      .from(applicationAnswers)
      .where(eq(applicationAnswers.workspaceId, workspaceId))
      .orderBy(asc(applicationAnswers.questionLabel));
    expect(answers).toEqual([
      { question: "Background check", answer: "agree" },
      { question: "Emergency phone", answer: "+1 555 0199" },
      { question: "Preferred shift", answer: "Night" },
      { question: "Why this role?", answer: "Because of the team." },
    ]);
  });

  test("sends people to the full form when the job requires more than it covers", async ({ page }) => {
    const slug = await addJob({ sections: { profile: { education: { visibility: "required" } } } });
    await page.goto(`${siteUrl}/${slug}`);

    await expect(page.getByRole("link", { name: "Open hosted form" })).toHaveAttribute(
      "href",
      new RegExp(`${slug}`),
    );
    await expect(page.getByRole("textbox")).toHaveCount(0);
  });
});
