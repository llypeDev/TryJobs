import { describe, expect, it } from "vitest";

import {
  buildGenericFeed,
  buildIndeedFeed,
  buildJoobleFeed,
  buildLinkedInFeed,
  buildTalentFeed,
  cdata,
  composeFeedDescription,
  feedJobTakesApply,
  feedLocation,
  feedSourceParam,
  incompleteIndeedLocations,
  jobFeedExclusion,
  jobFeedPath,
  linkedinDate,
  linkedinExperienceLevel,
  sanitizeForIndeedSync,
  sanitizeForLinkedIn,
  summarizeJobFeed,
  talentCategory,
  trackedJobUrl,
  type FeedApplyContext,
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
    apply: { phone: "optional", coverLetter: "hidden", resume: "required", questionsVersion: "v1" },
    ...overrides,
  };
}

/** A site where candidates apply without leaving it. */
const apply: FeedApplyContext = {
  clientId: "client-123",
  postUrl: "https://careers.example.test/api/job-boards/indeed/apply/acme",
  questionsUrl: (item, version) =>
    `https://careers.example.test/api/job-boards/indeed/apply/acme/questions/${item.id}?v=${version}`,
};

/** The settings inside an `*-apply-data` element, decoded. */
function applyData(xml: string, tag: string): URLSearchParams {
  const match = xml.match(new RegExp(`<${tag}><!\\[CDATA\\[(.*?)\\]\\]></${tag}>`));
  return new URLSearchParams(match?.[1] ?? "");
}

const ctx: JobFeedContext = {
  companyName: "Acme Stores",
  boardUrl: "https://careers.example.test/",
  jobUrl: (slug) => `https://careers.example.test/jobs/${slug}`,
  contactEmail: "jobs@example.test",
  linkedinCompanyId: "1234567",
  labels: { requirements: "Requirements", benefits: "Benefits" },
  compensation: () => "R$ 3.000 – R$ 4.000/mo",
  publisherUrl: "https://careers.example.test",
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

  it("tags job URLs with the site and with how the link reached it", () => {
    expect(trackedJobUrl("https://careers.example.test/jobs/a", "linkedin", "job_feed")).toBe(
      "https://careers.example.test/jobs/a?utm_source=linkedin&utm_medium=job_feed",
    );
    expect(trackedJobUrl("https://careers.example.test/jobs/a", "catho", "job_post")).toBe(
      "https://careers.example.test/jobs/a?utm_source=catho&utm_medium=job_post",
    );
    // The generic feed read without `?source=`: no site to name, but still from a feed.
    expect(trackedJobUrl("https://careers.example.test/jobs/a", null, "job_feed")).toBe(
      "https://careers.example.test/jobs/a?utm_medium=job_feed",
    );
    expect(trackedJobUrl("https://careers.example.test/jobs/a", "indeed", "job_feed", { source: "Indeed" })).toBe(
      "https://careers.example.test/jobs/a?utm_source=indeed&utm_medium=job_feed&source=Indeed",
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

  it("does not take a location that says the job is remote for a city", () => {
    const city = (location: string) => feedLocation(job({ location, jobLocationRegion: null })).city;
    for (const location of [
      "Remote", "remoto", "Remota", "À distance", "A distancia", "Télétravail", "Op afstand", "Home office", "Homeoffice",
      "Remote, LATAM", "Remote - Brazil", "Remoto (Brasil)",
    ]) {
      expect(city(location), location).toBeNull();
    }
    for (const location of ["Porto Alegre", "Remotown, TX", "Homestead, FL"]) {
      expect(city(location), location).toBe(location.split(",")[0]);
    }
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
  it("follows Indeed's Job Sync rules", () => {
    const xml = buildIndeedFeed(
      [job(), job({ id: "x", education: null, validThrough: null, workplaceType: "hybrid" })],
      { ...ctx, utmSource: "indeed", compensation: () => null },
    );
    expect(xml).toContain("<date><![CDATA[2026-12-01T12:00:00Z]]></date>");
    expect(xml).toContain("<expirationdate><![CDATA[2027-01-15]]></expirationdate>");
    expect(xml).toContain(
      "<url><![CDATA[https://careers.example.test/jobs/stock-coordinator?utm_source=indeed&utm_medium=job_feed&source=Indeed]]></url>",
    );
    expect(xml).toContain("<remotetype><![CDATA[Hybrid remote]]></remotetype>");
    // Indeed asks the recruiting system to name itself and the hiring organization.
    expect(xml).toContain(
      "<source><publisher><![CDATA[TryJobs]]></publisher><publisherurl><![CDATA[https://careers.example.test]]></publisherurl><job>",
    );
    expect(xml).toContain("<sourcename><![CDATA[Acme Stores]]></sourcename>");
    expect(xml).toContain("<lastactivitydate><![CDATA[2026-12-05T12:00:00Z]]></lastactivitydate>");
    // Indeed Apply is off: no apply data.
    expect(xml).not.toContain("indeed-apply-data");
    // Every element used must be in every job, blank when it has no value.
    const names = xml
      .split("<job>")
      .slice(1)
      .map((block) => [...block.split("</job>")[0]!.matchAll(/<([a-z]+)>/g)].map((match) => match[1]).filter((name) => !["p"].includes(name!)));
    expect(names[0]).toEqual(names[1]);
    expect(xml).toContain("<education></education>");
    expect(xml).toContain("<salary></salary>");
  });

  describe("location", () => {
    const remote = (overrides: Partial<FeedJob> = {}) =>
      job({
        workplaceType: "remote",
        location: null,
        jobLocationCountry: null,
        jobLocationRegion: null,
        remoteEligibleCountries: ["BR"],
        ...overrides,
      });
    /** `[city, state, country, remotetype]` of the only job in the feed. Every element must be there. */
    const place = (item: FeedJob) => {
      const xml = buildIndeedFeed([item], ctx);
      return ["city", "state", "country", "remotetype"].map(
        (name) => xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[(.*?)\\]\\]>)?</${name}>`))![1] ?? "",
      );
    };

    it("sends a fully remote job with no city as Remote, with a blank state", () => {
      expect(place(remote())).toEqual(["Remote", "", "BR", "Fully remote"]);
      // What follows "Remote" is a country or an area, not a state.
      for (const location of ["Remote", "Remoto", "Remote, LATAM", "Remoto, Brasil", "Home office"]) {
        expect(place(remote({ location })), location).toEqual(["Remote", "", "BR", "Fully remote"]);
      }
    });

    it("never sends Remote next to a real place", () => {
      // Open to residents of one state: the state alone.
      expect(place(remote({ location: "Remoto", jobLocationRegion: "RS" }))).toEqual(["", "RS", "BR", "Fully remote"]);
      // A city the recruiter wrote stays.
      expect(place(remote({ location: "Porto Alegre, RS" }))).toEqual(["Porto Alegre", "RS", "BR", "Fully remote"]);
    });

    it("leaves the city and the state of a remote job in Japan blank, as Indeed asks there", () => {
      expect(place(remote({ remoteEligibleCountries: ["JP"] }))).toEqual(["", "", "JP", "Fully remote"]);
    });

    it("does not call an on-site or hybrid job remote when its city is missing", () => {
      expect(place(job())).toEqual(["Porto Alegre", "RS", "BR", ""]);
      expect(place(job({ location: null, jobLocationRegion: null }))).toEqual(["", "", "BR", ""]);
      expect(place(job({ location: "Remote", jobLocationRegion: null, workplaceType: "hybrid" }))).toEqual(["", "", "BR", "Hybrid remote"]);
    });

    it("gives Indeed Apply a location that says the same", () => {
      const applyLocation = (item: FeedJob) =>
        applyData(buildIndeedFeed([item], { ...ctx, apply }), "indeed-apply-data").get("indeed-apply-jobLocation");
      expect(applyLocation(remote())).toBe("Remote, BR");
      expect(applyLocation(remote({ remoteEligibleCountries: [] }))).toBe("Remote");
      expect(applyLocation(remote({ jobLocationRegion: "RS" }))).toBe("RS, BR");
      expect(applyLocation(remote({ location: "Remoto, Brasil" }))).toBe("Remoto, Brasil");
    });

    it("says what is missing for Indeed to show each job for free", () => {
      const missing = (item: FeedJob) => incompleteIndeedLocations([item], ctx.labels)[0]?.missing ?? [];
      expect(missing(job())).toEqual([]);
      expect(missing(job({ location: "Porto Alegre", jobLocationRegion: null }))).toEqual(["state"]);
      expect(missing(job({ jobLocationCountry: null }))).toEqual(["country"]);
      expect(missing(job({ location: null, jobLocationRegion: null, jobLocationCountry: null }))).toEqual(["city", "state", "country"]);
      // A fully remote job needs only the country, unless it names a city.
      expect(missing(remote())).toEqual([]);
      expect(missing(remote({ location: "Remote, LATAM", remoteEligibleCountries: [] }))).toEqual(["country"]);
      expect(missing(remote({ location: "Porto Alegre" }))).toEqual(["state"]);
    });

    it("names only the jobs the feed lists", () => {
      const jobs = [job(), job({ id: "b", title: "B", jobLocationCountry: null }), job({ id: "c", jobLocationCountry: null, includeInJobFeeds: false })];
      expect(incompleteIndeedLocations(jobs, ctx.labels)).toEqual([{ id: "b", title: "B", missing: ["country"] }]);
    });
  });

  it("keeps only the tags Indeed documents for a description", () => {
    expect(
      sanitizeForIndeedSync(
        '<h2>About</h2><p>Read <a href="https://example.test">this</a> <i>now</i> <u>please</u></p><ol><li>One</li></ol><img src="x">',
      ),
    ).toBe("<h2>About</h2><p>Read this <em>now</em> please</p><ul><li>One</li></ul>");
  });

  it("adds Indeed Apply to each job that can take applications on Indeed", () => {
    const xml = buildIndeedFeed([job()], { ...ctx, utmSource: "indeed", apply });
    const data = applyData(xml, "indeed-apply-data");
    expect(Object.fromEntries(data)).toEqual({
      "indeed-apply-apiToken": "client-123",
      "indeed-apply-jobTitle": "Stock coordinator",
      "indeed-apply-jobId": "11111111-2222-4333-8444-555555555555",
      "indeed-apply-jobCompanyName": "Acme Stores",
      "indeed-apply-jobLocation": "Porto Alegre, RS",
      "indeed-apply-jobUrl": "https://careers.example.test/jobs/stock-coordinator?utm_source=indeed&utm_medium=job_feed&source=Indeed",
      "indeed-apply-postUrl": "https://careers.example.test/api/job-boards/indeed/apply/acme",
      "indeed-apply-questions":
        "https://careers.example.test/api/job-boards/indeed/apply/acme/questions/11111111-2222-4333-8444-555555555555?v=v1",
      "indeed-apply-name": "firstlastname",
      "indeed-apply-phone": "optional",
      "indeed-apply-coverletter": "hidden",
      "indeed-apply-resume": "required",
    });
    // Values are URL-encoded and none is empty, as Indeed requires.
    expect(xml).toContain("indeed-apply-jobTitle=Stock+coordinator&");
    expect([...data.values()].every((value) => value.length > 0)).toBe(true);
  });

  it("says which jobs can take applications on a site", () => {
    const long = "Senior stock and replenishment coordinator for all stores";
    expect(feedJobTakesApply(job(), "indeed")).toBe(true);
    expect(feedJobTakesApply(job({ apply: null }), "indeed")).toBe(false);
    expect(feedJobTakesApply(job({ title: long }), "indeed")).toBe(false);
    // The title limit is Indeed's alone.
    expect(feedJobTakesApply(job({ title: long }), "talent")).toBe(true);
  });

  it("leaves Indeed Apply out of a job that cannot use it", () => {
    const withData = (item: FeedJob, context: JobFeedContext = { ...ctx, apply }) =>
      buildIndeedFeed([item], context).includes("indeed-apply-data");
    expect(withData(job())).toBe(true);
    // The job requires something Indeed cannot ask for.
    expect(withData(job({ apply: null }))).toBe(false);
    // The title must match <title> and fit in 50 characters.
    expect(withData(job({ title: "Senior stock and replenishment coordinator for all stores" }))).toBe(false);
    // No API token stored.
    expect(withData(job(), { ...ctx, apply: { ...apply, clientId: null } })).toBe(false);
    // A long company name is cut, never sent empty.
    const long = buildIndeedFeed([job()], { ...ctx, apply, companyName: "A".repeat(80) });
    expect(applyData(long, "indeed-apply-data").get("indeed-apply-jobCompanyName")).toBe("A".repeat(50));
  });
});

describe("buildJoobleFeed", () => {
  it("writes Jooble's own elements and dates", () => {
    const xml = buildJoobleFeed([job()], { ...ctx, utmSource: "jooble" });
    expect(xml).toContain('<jobs><job id="11111111-2222-4333-8444-555555555555">');
    expect(xml).toContain("<link><![CDATA[https://careers.example.test/jobs/stock-coordinator?utm_source=jooble&utm_medium=job_feed]]></link>");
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
    expect(xml).toContain("?utm_source=talentcom&utm_medium=job_feed&source=talent]]></url>");
    expect(xml).toContain("<jobtype><![CDATA[Full time]]></jobtype><isremote><![CDATA[no]]></isremote>");
    expect(xml).toContain(
      "<salary><salary_max><![CDATA[4000]]></salary_max><salary_min><![CDATA[3000]]></salary_min><salary_currency><![CDATA[BRL]]></salary_currency><period><![CDATA[month]]></period><type><![CDATA[BASE_SALARY]]></type></salary>",
    );
    expect(xml).toContain(
      "<source><publisher><![CDATA[TryJobs]]></publisher><publisherurl><![CDATA[https://careers.example.test]]></publisherurl><lastbuilddate>",
    );
    // "Operations" is not one of Talent.com's categories, and Talent Apply is off.
    expect(xml).not.toContain("<category>");
    expect(xml).not.toContain("talent-apply-data");
  });

  it("sends only the categories Talent.com reads", () => {
    expect(talentCategory("human resources")).toBe("Human Resources");
    expect(talentCategory("Tecnologia da Informação")).toBe("IT");
    expect(talentCategory(null, "Vendas")).toBe("Sales");
    expect(talentCategory("Operations", "Squad Atlas")).toBeNull();
    const xml = buildTalentFeed([job({ department: "Logística" })], ctx);
    expect(xml).toContain("<category><![CDATA[Logistics]]></category>");
  });

  it("adds Talent Apply to each job that can take applications on Talent.com", () => {
    const talent = { ...apply, clientId: null, postUrl: "https://careers.example.test/api/job-boards/talentcom/apply/acme" };
    const xml = buildTalentFeed([job()], { ...ctx, apply: talent });
    expect(xml).toContain(
      "<talent-apply-data><![CDATA[talent-apply-posturl=https%3A%2F%2Fcareers.example.test%2Fapi%2Fjob-boards%2Ftalentcom%2Fapply%2Facme&talent-apply-questions=https%3A%2F%2F",
    );
    expect(applyData(xml, "talent-apply-data").get("talent-apply-questions")).toContain("/questions/11111111-2222-4333-8444-555555555555?v=v1");
    expect(buildTalentFeed([job({ apply: null })], { ...ctx, apply: talent })).not.toContain("talent-apply-data");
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
    expect(xml).toContain("<url><![CDATA[https://careers.example.test/jobs/stock-coordinator?utm_source=jooble&utm_medium=job_feed]]></url>");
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
    expect(xml).toContain("<applyUrl><![CDATA[https://careers.example.test/jobs/stock-coordinator?utm_source=linkedin&utm_medium=job_feed]]></applyUrl>");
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
