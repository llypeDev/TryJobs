import { describe, expect, it } from "vitest";

import {
  buildGenericFeed,
  buildIndeedFeed,
  buildJoobleFeed,
  buildLinkedInFeed,
  buildTalentFeed,
  cdata,
  composeFeedDescription,
  feedLocation,
  feedSourceParam,
  jobFeedExclusion,
  jobFeedPath,
  linkedinDate,
  linkedinExperienceLevel,
  sanitizeForLinkedIn,
  summarizeJobFeed,
  trackedJobUrl,
  type FeedJob,
  type JobFeedContext,
} from "./build";

const LONG_DESCRIPTION =
  "<p>Join the team that keeps our stores stocked. You will plan replenishment, work with suppliers and coach a small crew every day.</p>";

function job(overrides: Partial<FeedJob> = {}): FeedJob {
  return {
    id: "11111111-2222-4333-8444-555555555555",
    slug: "stock-coordinator",
    title: "Stock coordinator",
    description: LONG_DESCRIPTION,
    requirements: null,
    benefits: null,
    sections: [],
    department: "Operations",
    sector: null,
    location: "Porto Alegre, RS",
    employmentType: "full_time",
    workplaceType: "onsite",
    experienceLevel: "Senior · 3–5 years",
    education: "High school",
    keywords: ["Inventory", "Excel"],
    salaryMin: 3000,
    salaryMax: 4000,
    currency: "BRL",
    salaryPeriod: "monthly",
    jobLocationCountry: "BR",
    jobLocationRegion: "RS",
    remoteEligibleCountries: [],
    publishedAt: new Date("2026-12-01T12:00:00Z"),
    createdAt: new Date("2026-11-30T12:00:00Z"),
    updatedAt: new Date("2026-12-05T12:00:00Z"),
    validThrough: new Date("2027-01-15T23:59:59Z"),
    includeInJobFeeds: true,
    requisitionReference: "REQ-0007",
    ...overrides,
  };
}

const ctx: JobFeedContext = {
  companyName: "Acme Stores",
  boardUrl: "https://careers.example.test/",
  jobUrl: (slug) => `https://careers.example.test/jobs/${slug}`,
  contactEmail: "jobs@example.test",
  linkedinCompanyId: "1234567",
  labels: { requirements: "Requirements", benefits: "Benefits" },
  compensation: () => "R$ 3.000 – R$ 4.000/mo",
  utmSource: null,
  now: new Date("2026-12-15T10:00:00Z"),
};

describe("xml primitives", () => {
  it("splits ]]> so CDATA cannot be closed early and drops forbidden characters", () => {
    expect(cdata("a]]>b\u0001")).toBe("<![CDATA[a]]]]><![CDATA[>b]]>");
  });

  it("accepts only simple ?source= values", () => {
    expect(feedSourceParam("Jooble")).toBe("jooble");
    expect(feedSourceParam("talent_com-br")).toBe("talent_com-br");
    expect(feedSourceParam("bad source")).toBeNull();
    expect(feedSourceParam("x".repeat(41))).toBeNull();
    expect(feedSourceParam("<script>")).toBeNull();
    expect(feedSourceParam(null)).toBeNull();
  });

  it("tags job URLs with utm_source only when asked", () => {
    expect(trackedJobUrl("https://careers.example.test/jobs/a", null)).toBe("https://careers.example.test/jobs/a");
    expect(trackedJobUrl("https://careers.example.test/jobs/a", "linkedin")).toBe(
      "https://careers.example.test/jobs/a?utm_source=linkedin",
    );
    expect(trackedJobUrl("https://careers.example.test/jobs/a", "indeed", { source: "Indeed" })).toBe(
      "https://careers.example.test/jobs/a?utm_source=indeed&source=Indeed",
    );
  });

  it("builds feed paths under the board base", () => {
    expect(jobFeedPath("", "jobs")).toBe("/feeds/jobs.xml");
    expect(jobFeedPath("/board/acme", "linkedin")).toBe("/board/acme/feeds/linkedin.xml");
  });
});

describe("field mapping", () => {
  it("reads city, state and country from the location and structured fields", () => {
    expect(feedLocation(job())).toEqual({ display: "Porto Alegre, RS", city: "Porto Alegre", state: "RS", country: "BR" });
    expect(
      feedLocation(job({ location: "Remote", workplaceType: "remote", jobLocationCountry: null, jobLocationRegion: null, remoteEligibleCountries: ["br"] })),
    ).toEqual({ display: "Remote", city: null, state: null, country: "BR" });
  });

  it("maps experience only when the level starts with a known term", () => {
    expect(linkedinExperienceLevel("Senior · 3–5 years")).toBe("MID_SENIOR_LEVEL");
    expect(linkedinExperienceLevel("Estágio")).toBe("INTERNSHIP");
    expect(linkedinExperienceLevel("Júnior")).toBe("ENTRY_LEVEL");
    expect(linkedinExperienceLevel("3–5 years")).toBeNull();
    expect(linkedinExperienceLevel(null)).toBeNull();
  });

  it("formats LinkedIn dates as MM/DD/YYYY in UTC", () => {
    expect(linkedinDate(new Date("2027-01-05T23:30:00Z"))).toBe("01/05/2027");
  });

  it("adds requirements and benefits with headings when there are no sections", () => {
    const html = composeFeedDescription(job({ description: "Line one\nline two", requirements: "<ul><li>Excel</li></ul>", benefits: "Meal & transport" }), ctx.labels);
    expect(html).toBe(
      "<p>Line one<br>line two</p><h2>Requirements</h2><ul><li>Excel</li></ul><h2>Benefits</h2><p>Meal &amp; transport</p>",
    );
  });

  it("keeps only LinkedIn's tags and turns headings into bold paragraphs", () => {
    expect(sanitizeForLinkedIn('<h2>Perks</h2><ul><li><a href="x">Gym</a></li></ul><img src="y"><ol><li>One</li></ol>')).toBe(
      "<p><strong>Perks</strong></p><ul><li>Gym</li></ul><ul><li>One</li></ul>",
    );
  });
});

describe("exclusions", () => {
  it("leaves out opted-out jobs from every feed", () => {
    for (const format of ["generic", "indeed", "linkedin", "jooble", "talent"] as const) {
      expect(jobFeedExclusion(job({ includeInJobFeeds: false }), format, ctx.labels)).toBe("optedOut");
    }
  });

  it("applies each site's own description and location rules", () => {
    const short = job({ description: "<p>Short.</p>" });
    expect(jobFeedExclusion(short, "linkedin", ctx.labels)).toBe("descriptionTooShort");
    expect(jobFeedExclusion(short, "indeed", ctx.labels)).toBeNull();
    const noCountry = job({ jobLocationCountry: null });
    expect(jobFeedExclusion(noCountry, "linkedin", ctx.labels)).toBe("missingLocation");
    expect(jobFeedExclusion(noCountry, "indeed", ctx.labels)).toBeNull();
    // Between Talent.com's 50 characters and LinkedIn's 100.
    const medium = job({ description: `<p>${"a".repeat(70)}</p>` });
    expect(jobFeedExclusion(medium, "talent", ctx.labels)).toBeNull();
    expect(jobFeedExclusion(medium, "linkedin", ctx.labels)).toBe("descriptionTooShort");
    expect(jobFeedExclusion(noCountry, "talent", ctx.labels)).toBe("missingLocation");
    expect(jobFeedExclusion(job({ location: null }), "jooble", ctx.labels)).toBe("missingLocation");
    expect(jobFeedExclusion(job({ location: null, workplaceType: "remote" }), "jooble", ctx.labels)).toBeNull();
  });

  it("summarises what a feed lists and leaves out", () => {
    const jobs = [job(), job({ id: "b", title: "B", includeInJobFeeds: false })];
    expect(summarizeJobFeed("generic", jobs, ctx.labels)).toEqual({
      included: 1,
      excluded: [{ id: "b", title: "B", reason: "optedOut" }],
    });
  });
});

describe("buildIndeedFeed", () => {
  it("follows Indeed's Job Sync rules for a direct employer", () => {
    const xml = buildIndeedFeed(
      [job(), job({ id: "x", education: null, validThrough: null, workplaceType: "hybrid" })],
      { ...ctx, utmSource: "indeed", compensation: () => null },
    );
    expect(xml).toContain("<date><![CDATA[2026-12-01T12:00:00Z]]></date>");
    expect(xml).toContain("<expirationdate><![CDATA[2027-01-15]]></expirationdate>");
    expect(xml).toContain(
      "<url><![CDATA[https://careers.example.test/jobs/stock-coordinator?utm_source=indeed&source=Indeed]]></url>",
    );
    expect(xml).toContain("<remotetype><![CDATA[Hybrid remote]]></remotetype>");
    // Publisher elements are for ATS vendors, not for the employer.
    expect(xml).not.toContain("<publisher");
    expect(xml).not.toContain("<sourcename>");
    // Every element used must be in every job, blank when it has no value.
    const names = xml
      .split("<job>")
      .slice(1)
      .map((block) => [...block.split("</job>")[0]!.matchAll(/<([a-z]+)>/g)].map((match) => match[1]).filter((name) => !["p"].includes(name!)));
    expect(names[0]).toEqual(names[1]);
    expect(xml).toContain("<education></education>");
    expect(xml).toContain("<salary></salary>");
  });
});

describe("buildJoobleFeed", () => {
  it("writes Jooble's own elements and dates", () => {
    const xml = buildJoobleFeed([job()], { ...ctx, utmSource: "jooble" });
    expect(xml).toContain('<jobs><job id="11111111-2222-4333-8444-555555555555">');
    expect(xml).toContain("<link><![CDATA[https://careers.example.test/jobs/stock-coordinator?utm_source=jooble]]></link>");
    expect(xml).toContain("<name><![CDATA[Stock coordinator]]></name>");
    expect(xml).toContain("<region><![CDATA[Porto Alegre, RS]]></region>");
    expect(xml).toContain("<company><![CDATA[Acme Stores]]></company>");
    expect(xml).toContain("<pubdate>01.12.2026</pubdate><updated>05.12.2026</updated><expire>15.01.2027</expire>");
    expect(xml).toContain("<jobtype>full-time</jobtype>");
    expect(xml.trimEnd().endsWith("</job></jobs>")).toBe(true);
  });
});

describe("buildTalentFeed", () => {
  it("writes Talent.com's own elements, dates and salary", () => {
    const xml = buildTalentFeed([job()], { ...ctx, utmSource: "talentcom" });
    expect(xml).toContain("<dateposted><![CDATA[2026-12-01T12:00:00Z]]></dateposted>");
    expect(xml).toContain("<expirationdate><![CDATA[01-15-2027T23:59:59Z]]></expirationdate>");
    expect(xml).toContain("?utm_source=talentcom&source=talent]]></url>");
    expect(xml).toContain("<jobtype><![CDATA[Full time]]></jobtype><isremote><![CDATA[no]]></isremote>");
    expect(xml).toContain(
      "<salary><salary_max><![CDATA[4000]]></salary_max><salary_min><![CDATA[3000]]></salary_min><salary_currency><![CDATA[BRL]]></salary_currency><period><![CDATA[month]]></period><type><![CDATA[BASE_SALARY]]></type></salary>",
    );
  });
});

describe("buildGenericFeed", () => {
  it("writes the Indeed-style elements for each listed job", () => {
    const xml = buildGenericFeed([job(), job({ id: "x", slug: "hidden", includeInJobFeeds: false })], { ...ctx, utmSource: "jooble" });
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<source>')).toBe(true);
    expect(xml).toContain("<publisher><![CDATA[Acme Stores]]></publisher>");
    expect(xml).toContain("<publisherurl><![CDATA[https://careers.example.test/]]></publisherurl>");
    expect(xml).toContain("<referencenumber><![CDATA[11111111-2222-4333-8444-555555555555]]></referencenumber>");
    expect(xml).toContain("<requisitionid><![CDATA[REQ-0007]]></requisitionid>");
    expect(xml).toContain("<url><![CDATA[https://careers.example.test/jobs/stock-coordinator?utm_source=jooble]]></url>");
    expect(xml).toContain("<city><![CDATA[Porto Alegre]]></city><state><![CDATA[RS]]></state><country><![CDATA[BR]]></country>");
    expect(xml).toContain("<email><![CDATA[jobs@example.test]]></email>");
    expect(xml).toContain("<salary><![CDATA[R$ 3.000 – R$ 4.000/mo]]></salary>");
    expect(xml).toContain("<jobtype><![CDATA[fulltime]]></jobtype>");
    expect(xml).toContain("<category><![CDATA[Operations]]></category>");
    expect(xml).toContain("<date><![CDATA[Tue, 01 Dec 2026 12:00:00 GMT]]></date>");
    expect(xml).toContain("<expirationdate><![CDATA[Fri, 15 Jan 2027 23:59:59 GMT]]></expirationdate>");
    expect(xml).not.toContain("hidden");
    expect(xml.match(/<job>/g)).toHaveLength(1);
  });

  it("omits optional elements that have no value", () => {
    const xml = buildGenericFeed([job({ requisitionReference: null, validThrough: null })], { ...ctx, contactEmail: null, compensation: () => null });
    expect(xml).toContain("<requisitionid><![CDATA[11111111-2222-4333-8444-555555555555]]></requisitionid>");
    expect(xml).not.toContain("<email>");
    expect(xml).not.toContain("<salary>");
    expect(xml).not.toContain("<expirationdate>");
  });

  it("stays valid XML when job content contains markup and CDATA terminators", () => {
    const xml = buildGenericFeed([job({ title: "Lead ]]> <b>&", description: `${LONG_DESCRIPTION}<script>alert(1)</script>` })], ctx);
    expect(xml).toContain("<title><![CDATA[Lead ]]]]><![CDATA[> <b>&]]></title>");
    expect(xml).not.toContain("<script>");
  });
});

describe("buildLinkedInFeed", () => {
  it("writes LinkedIn's elements and enumerations", () => {
    const xml = buildLinkedInFeed([job()], { ...ctx, utmSource: "linkedin" });
    expect(xml).toContain("<publisherUrl><![CDATA[https://careers.example.test/]]></publisherUrl>");
    expect(xml).toContain("<expectedJobCount>1</expectedJobCount>");
    expect(xml).toContain("<partnerJobId><![CDATA[11111111-2222-4333-8444-555555555555]]></partnerJobId>");
    expect(xml).toContain("<companyId>1234567</companyId>");
    expect(xml).toContain("<applyUrl><![CDATA[https://careers.example.test/jobs/stock-coordinator?utm_source=linkedin]]></applyUrl>");
    expect(xml).toContain("<workplaceTypes>On-site</workplaceTypes>");
    expect(xml).toContain("<jobtype>FULL_TIME</jobtype>");
    expect(xml).toContain("<experienceLevel>MID_SENIOR_LEVEL</experienceLevel>");
    expect(xml).toContain(
      "<salaries><salary><highEnd><amount>4000</amount><currencyCode>BRL</currencyCode></highEnd><lowEnd><amount>3000</amount><currencyCode>BRL</currencyCode></lowEnd><period>MONTHLY</period><type>BASE_SALARY</type></salary></salaries>",
    );
    expect(xml).toContain("<listDate>12/01/2026</listDate>");
    expect(xml).toContain("<expirationDate>01/15/2027</expirationDate>");
    expect(xml).toContain("<posterEmail><![CDATA[jobs@example.test]]></posterEmail>");
    expect(xml).toContain("<skills><skill><![CDATA[Inventory]]></skill><skill><![CDATA[Excel]]></skill></skills>");
  });

  it("counts only the jobs it lists and skips a non-numeric company id", () => {
    const xml = buildLinkedInFeed([job(), job({ id: "short", description: "Too short" })], { ...ctx, linkedinCompanyId: "abc" });
    expect(xml).toContain("<expectedJobCount>1</expectedJobCount>");
    expect(xml).not.toContain("<companyId>");
    expect(xml).not.toContain("short");
  });

  it("leaves out the salary when a bound or the currency is missing", () => {
    expect(buildLinkedInFeed([job({ salaryMax: null })], ctx)).not.toContain("<salaries>");
    expect(buildLinkedInFeed([job({ currency: null })], ctx)).not.toContain("<salaries>");
  });
});
