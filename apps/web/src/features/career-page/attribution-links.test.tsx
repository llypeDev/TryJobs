import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

const page = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useSearchParams: () => new URLSearchParams(page.search),
}));

import en from "../../../messages/en.json";
import { CAREER_PRESETS, type CareerPageConfig } from "@/features/career-page/config";
import { presetCopyFor } from "@/features/career-page/preset-copy";
import type { WorkspaceBoardBranding } from "@/features/workspaces/board";

import { CareerPageRender } from "./CareerPageRender";
import { JobChrome } from "./job/JobChrome";
import type { JobLike } from "./job/jobMeta";
import type { Job } from "./types";

const workspace: WorkspaceBoardBranding & { id: string } = {
  id: "org_1",
  name: "Acme",
  slug: "acme",
  logoUrl: null,
  fullLogoUrl: null,
  tagline: null,
  description: null,
  websiteUrl: null,
  primaryColor: "#4f46e5",
  heroImageUrl: null,
  jobHeroImageUrl: null,
  boardStyle: "default" as WorkspaceBoardBranding["boardStyle"],
  logoStyle: "default" as WorkspaceBoardBranding["logoStyle"],
  legalConfigured: false,
  consentCheckboxText: null,
  legalPages: null,
  hideTryJobsBranding: false,
};

const jobs: Job[] = [
  { id: "1", slug: "eng", title: "Backend Engineer", department: "Engineering", location: "Berlin", employmentType: "full_time", workplaceType: "hybrid" },
  { id: "2", slug: "des", title: "Product Designer", department: "Design", location: "Lisbon", employmentType: "contract", workplaceType: "onsite" },
];

const TAG = "?utm_source=jooble&utm_medium=job_feed";
const templates = Object.keys(CAREER_PRESETS) as (keyof typeof CAREER_PRESETS)[];
const preset = (template: keyof typeof CAREER_PRESETS) => CAREER_PRESETS[template](presetCopyFor("en"), "en");

const render = (element: React.ReactElement) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      {element}
    </NextIntlClientProvider>,
  );
const careerPage = (config: CareerPageConfig, list = jobs) =>
  render(<CareerPageRender config={config} workspace={workspace} jobs={list} boardRoot="" portalEnabled />);

/** Links to a job, its form or the portal, as the browser gets them. */
const linksOnTheWayToApplying = (markup: string) =>
  [...markup.matchAll(/href="([^"]*)"/g)]
    .map((match) => match[1].replaceAll("&amp;", "&"))
    .filter((href) => /^\/(jobs\/|apply\/|portal)/.test(href));

describe("links on the way to applying keep where the candidate came from", () => {
  beforeEach(() => {
    page.search = TAG;
  });

  it.each(templates)("on the %s career page", (template) => {
    const links = linksOnTheWayToApplying(careerPage(preset(template)));
    expect(links).toEqual(expect.arrayContaining([`/jobs/eng${TAG}`, `/jobs/des${TAG}`]));
    expect(links.filter((href) => !href.endsWith(TAG))).toEqual([]);
  });

  it.each(templates)("on the %s career page without open jobs", (template) => {
    const links = linksOnTheWayToApplying(careerPage(preset(template), []));
    expect(links.filter((href) => !href.endsWith(TAG))).toEqual([]);
  });

  it.each(templates)("on a %s job page, including the way back to the list", (template) => {
    const markup = render(
      <JobChrome
        config={preset(template)}
        workspace={workspace}
        job={jobs[0] as unknown as JobLike}
        boardRoot=""
        portalEnabled
        activeTab="overview"
      >
        body
      </JobChrome>,
    );
    const links = linksOnTheWayToApplying(markup);
    expect(links).toContain(`/apply/eng${TAG}`);
    expect(links.filter((href) => !href.endsWith(TAG))).toEqual([]);
    expect(markup.replaceAll("&amp;", "&")).toContain(`href="/${TAG}"`);
    expect(markup).not.toContain('href="/"');
  });

  it.each(templates)("and stay clean on the %s career page when nobody sent the candidate", (template) => {
    page.search = "?page=2";
    const links = linksOnTheWayToApplying(careerPage(preset(template)));
    expect(links).toEqual(expect.arrayContaining(["/jobs/eng", "/jobs/des"]));
    expect(links.filter((href) => href.includes("?"))).toEqual([]);
  });
});
