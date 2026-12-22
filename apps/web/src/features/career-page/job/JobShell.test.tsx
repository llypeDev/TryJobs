import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import en from "../../../../messages/en.json";
import { CAREER_PRESETS, type CareerPageConfig } from "@/features/career-page/config";
import { CareerPageRender } from "@/features/career-page/CareerPageRender";
import { presetCopyFor } from "@/features/career-page/preset-copy";
import type { WorkspaceBoardBranding } from "@/features/workspaces/board";

import { JobShell } from "./JobShell";
import type { JobLike } from "./jobMeta";

type Workspace = WorkspaceBoardBranding & { id: string };

const workspace: Workspace = {
  id: "org_1",
  name: "Acme",
  slug: "acme",
  logoUrl: "/uploads/logo.png",
  fullLogoUrl: "/uploads/wordmark.png",
  tagline: null,
  description: null,
  websiteUrl: null,
  primaryColor: "#4f46e5",
  heroImageUrl: "/uploads/default.png",
  jobHeroImageUrl: null,
  boardStyle: "default" as WorkspaceBoardBranding["boardStyle"],
  logoStyle: "bordered",
  legalConfigured: false,
  consentCheckboxText: null,
  legalPages: null,
  hideTryJobsBranding: false,
};

const job = {
  slug: "eng",
  title: "Backend Engineer",
  department: "Engineering",
  location: "Berlin",
  employmentType: "full_time",
  workplaceType: "hybrid",
} as JobLike;

function playful(hero: Partial<CareerPageConfig["hero"]> = {}): CareerPageConfig {
  const config = CAREER_PRESETS.playful(presetCopyFor("en"), "en");
  return { ...config, hero: { ...config.hero, ...hero } };
}

function withIntl(element: React.ReactElement) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>{element}</NextIntlClientProvider>,
  );
}

function jobPage(config: CareerPageConfig, overrides: Partial<Workspace> = {}) {
  return withIntl(
    <JobShell
      config={config}
      workspace={{ ...workspace, ...overrides }}
      job={job}
      boardRoot="/"
      activeTab="overview"
      variant="playful"
    >
      body
    </JobShell>,
  );
}

function listPage(config: CareerPageConfig) {
  return withIntl(
    createElement(CareerPageRender, { config, workspace, jobs: [], boardRoot: "/" }),
  );
}

const header = (markup: string) => markup.match(/<header[\s\S]*?<\/header>/)?.[0] ?? "";
/** The image band: everything before the row that holds the logo. */
const band = (markup: string) => header(markup).split("max-w-5xl")[0];
const logoTag = (markup: string) => header(markup).match(/<img[^>]*>/)?.[0];

describe("JobShell on the Playful template", () => {
  it("draws the banner and the logo exactly as the career page does", () => {
    const config = playful();
    expect(band(jobPage(config))).toBe(band(listPage(config)));
    expect(logoTag(jobPage(config))).toBe(logoTag(listPage(config)));
  });

  it("ignores a wordmark choice left over from another template", () => {
    expect(logoTag(jobPage(playful({ logoType: "fullLogo" })))).toContain("/uploads/logo.png");
  });

  it("prefers the job page banner, then the career page's, then the default one", () => {
    const config = playful({ imageUrl: "/uploads/career.png" });
    expect(band(jobPage(config, { jobHeroImageUrl: "/uploads/job.png" }))).toContain("/uploads/job.png");
    expect(band(jobPage(config))).toContain("/uploads/career.png");
    expect(band(jobPage(playful()))).toContain("/uploads/default.png");
  });

  it("keeps the back link off the banner", () => {
    const markup = jobPage(playful());
    expect(band(markup)).not.toContain("<a ");
    expect(header(markup)).toContain('href="/"');
  });
});
