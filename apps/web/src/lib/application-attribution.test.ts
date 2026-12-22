import { describe, expect, it } from "vitest";

import { JOB_BOARDS } from "@/features/job-boards/catalog";
import { trackedJobUrl } from "@/features/job-feeds/build";

import {
  arrivedThroughIntegration,
  attributionQuery,
  hostOf,
  knownSourceKey,
  readApplicationOrigin,
  readAttribution,
  resolveApplicationSource,
} from "./application-attribution";

function fromQuery(query: string, siteHost = "careers.example.test") {
  const params = new URLSearchParams(query);
  return readAttribution((name) => params.get(name), { siteHost });
}

describe("hostOf", () => {
  it("reads hosts from URLs and bare domains", () => {
    expect(hostOf("https://www.LinkedIn.com/jobs/view/1")).toBe("linkedin.com");
    expect(hostOf("blog.example.test")).toBe("blog.example.test");
    expect(hostOf("career fair")).toBeNull();
    expect(hostOf("")).toBeNull();
  });
});

describe("knownSourceKey", () => {
  it("matches names in any case or spacing", () => {
    expect(knownSourceKey("LinkedIn")).toBe("linkedin");
    expect(knownSourceKey("linkedin_jobs")).toBe("linkedin");
    expect(knownSourceKey("ChatGPT.com")).toBe("chatgpt");
    expect(knownSourceKey("Get on Board")).toBe("getonboard");
    expect(knownSourceKey("twitter")).toBe("x");
  });

  it("matches country domains", () => {
    expect(knownSourceKey("www.google.cl")).toBe("google");
    expect(knownSourceKey("cl.indeed.com")).toBe("indeed");
    expect(knownSourceKey("l.facebook.com")).toBe("facebook");
    expect(knownSourceKey("lnkd.in")).toBe("linkedin");
  });

  it("returns null for unknown values", () => {
    expect(knownSourceKey("career fair")).toBeNull();
    expect(knownSourceKey("blog.example.test")).toBeNull();
  });
});

describe("resolveApplicationSource", () => {
  it("prefers the source parameter", () => {
    expect(resolveApplicationSource(fromQuery("utm_source=linkedin&referrer=google.com"))).toBe("linkedin");
    expect(resolveApplicationSource(fromQuery("ref=whatsapp"))).toBe("whatsapp");
    expect(resolveApplicationSource(fromQuery("gh_src=Indeed"))).toBe("indeed");
  });

  it("keeps unknown sources readable", () => {
    expect(resolveApplicationSource(fromQuery("utm_source=Feria Laboral 2026"))).toBe("feria_laboral_2026");
    expect(resolveApplicationSource(fromQuery("utm_source=newsletter.example.test"))).toBe("newsletter.example.test");
  });

  it("reads email campaigns from the medium", () => {
    expect(resolveApplicationSource(fromQuery("utm_medium=email&utm_campaign=december"))).toBe("email");
  });

  it("falls back to the referrer, known or by host", () => {
    expect(resolveApplicationSource(fromQuery("referrer=https://www.google.com.ar/"))).toBe("google");
    expect(resolveApplicationSource(fromQuery("referrer=blog.example.test"))).toBe("blog.example.test");
  });

  it("ignores the career site itself and empty values", () => {
    expect(fromQuery("referrer=https://careers.example.test/jobs/x")).toBeNull();
    expect(resolveApplicationSource(fromQuery(""))).toBeNull();
    expect(resolveApplicationSource(null)).toBeNull();
  });

  it("keeps the campaign details", () => {
    expect(fromQuery("utm_source=linkedin&utm_medium=social&utm_campaign=q4")).toEqual({
      sourceParam: "linkedin",
      medium: "social",
      campaign: "q4",
      content: null,
      term: null,
      referrerHost: null,
    });
  });

  it("caps long values", () => {
    const long = "a".repeat(500);
    expect(fromQuery(`utm_campaign=${long}`)?.campaign).toHaveLength(120);
  });
});

describe("readApplicationOrigin", () => {
  /** What an application that followed `query` keeps in its snapshot. */
  const origin = (query: string, channel = "public_form") =>
    readApplicationOrigin({ firstName: "Ada", channel, attribution: fromQuery(query) });

  it("tells each job site's integration from any other link naming the site", () => {
    for (const board of JOB_BOARDS.filter((item) => item.mode !== "automatic")) {
      const medium = board.mode === "feed" ? "job_feed" : "job_post";
      const { search } = new URL(trackedJobUrl("https://careers.example.test/jobs/a", board.id, medium));
      expect(resolveApplicationSource(fromQuery(search)), board.id).toBe(board.id);
      expect(origin(search).arrival, board.id).toBe(medium);
      expect(origin(`utm_source=${board.id}`).arrival, board.id).toBe("tagged_link");
    }
  });

  it("recognises the tag Google for Jobs adds to its links", () => {
    const query = "utm_campaign=google_jobs_apply&utm_source=google_jobs_apply&utm_medium=organic";
    expect(resolveApplicationSource(fromQuery(query))).toBe("google");
    expect(origin(query)).toEqual({ arrival: "google_jobs", campaign: null, referrerHost: null });
  });

  it("reads an application the job site posted, whatever else it carries", () => {
    expect(readApplicationOrigin({ channel: "job_board" }).arrival).toBe("site_apply");
  });

  it("explains the source in the order it is resolved", () => {
    expect(origin("utm_source=linkedin&utm_campaign=q4&referrer=google.com")).toEqual({
      arrival: "tagged_link",
      campaign: "q4",
      referrerHost: "google.com",
    });
    expect(origin("utm_medium=email&referrer=google.com").arrival).toBe("tagged_link");
    // The source comes from the referrer here, so the arrival does too.
    expect(origin("utm_campaign=q4&referrer=google.com").arrival).toBe("referrer");
    expect(origin("utm_campaign=q4").arrival).toBe("tagged_link");
  });

  it("says nothing about an application without a recorded link", () => {
    const none = { arrival: null, campaign: null, referrerHost: null };
    expect(origin("")).toEqual(none);
    for (const snapshot of [null, undefined, "text", 3, [], {}, { attribution: "x" }, { attribution: { medium: 1 } }]) {
      expect(readApplicationOrigin(snapshot)).toEqual(none);
    }
  });

  it("counts only the arrivals an integration caused", () => {
    expect(
      (["site_apply", "job_feed", "job_post", "google_jobs"] as const).every(arrivedThroughIntegration),
    ).toBe(true);
    expect(([null, "tagged_link", "referrer"] as const).some(arrivedThroughIntegration)).toBe(false);
  });
});

describe("attributionQuery", () => {
  it("carries tracking parameters and an external referrer", () => {
    expect(
      attributionQuery(
        new URLSearchParams("utm_source=linkedin&utm_campaign=q4&other=1"),
        "https://www.linkedin.com/",
        "careers.example.test",
      ),
    ).toBe("?utm_source=linkedin&utm_campaign=q4&referrer=linkedin.com");
  });

  it("drops a referrer from the career site and returns nothing without data", () => {
    expect(attributionQuery(new URLSearchParams(""), "https://careers.example.test/", "careers.example.test")).toBe("");
    expect(attributionQuery(new URLSearchParams(""), null, null)).toBe("");
  });
});
