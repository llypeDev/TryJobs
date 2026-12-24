import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  enforceRateLimit: vi.fn(),
}));

vi.mock("@/server/api/auth", () => ({
  getRequestRateLimit: () => null,
}));
vi.mock("@/server/api/idempotency", () => ({
  releaseIdempotencyReservation: vi.fn(async () => undefined),
}));
vi.mock("@/server/observability/metrics", () => ({
  recordHttpError: vi.fn(),
  recordHttpRequest: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({
  createLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }),
}));
vi.mock("@/server/api/ratelimit", () => ({
  clientIp: () => "203.0.113.10",
  enforceRateLimit: mocks.enforceRateLimit,
  rateLimitResultFromError: () => null,
}));

import { GET } from "./route";
import { embedWidgetStrings } from "@/features/career-page/widget-strings";

describe("GET /embed/widget.js", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enforceRateLimit.mockResolvedValue({
      limit: 120,
      remaining: 119,
      resetAt: Date.now() + 60_000,
    });
  });

  it("ships the legal-consent payload contract for the public application form", async () => {
    const response = await GET(
      new Request("https://tryjobs.example/embed/widget.js?pk=pk_test"),
    );
    const script = await response.text();

    expect(response.status).toBe(200);
    expect(script).toContain("legalConfigured");
    expect(script).toContain("consentText");
    expect(script).toContain("consentGiven");
    expect(script).toContain('consentInput.type = "checkbox"');
  });

  it("ships the hidden honeypot field and sends it with the payload", async () => {
    const response = await GET(new Request("https://tryjobs.example/embed/widget.js"));
    const script = await response.text();

    expect(script).toContain('hp.name = "_hp"');
    expect(script).toContain("payload._hp = hp.value");
    expect(() => new Function(script)).not.toThrow();
  });

  it("reads the documented data attributes and has no undefined free variables in boot", async () => {
    const response = await GET(new Request("https://tryjobs.example/embed/widget.js"));
    const script = await response.text();

    for (const attr of ["data-pk", "data-job", "data-theme", "data-accent", "data-department", "data-limit", "data-container"]) {
      expect(script).toContain(`"${attr}"`);
    }
    // Regression: boot() once referenced an undeclared `workspace` and threw.
    expect(script).not.toMatch(/\bworkspace\b\s*&&|!workspace/);
    expect(() => new Function(script)).not.toThrow();
  });

  describe("application form", () => {
    async function widget() {
      const response = await GET(new Request("https://tryjobs.example/embed/widget.js"));
      const script = await response.text();
      expect(() => new Function(script)).not.toThrow();
      return script;
    }

    it("renders select, consent and info questions as their own controls, not text boxes", async () => {
      const script = await widget();

      expect(script).toContain('qn.type === "select"');
      expect(script).toContain('qn.type === "consent"');
      expect(script).toContain('qn.type === "info"');
      // A consent question is answered "agree" when ticked.
      expect(script).toContain('box.checked ? "agree" : ""');
    });

    it("falls back to the hosted form for details it cannot collect", async () => {
      const script = await widget();

      expect(script).toContain("needs(pr.education) || needs(pr.experience) || needs(p.photo)");
      expect(script).toContain("fallBackToHostedForm");
    });

    it("shows the API's field errors under the field and restarts the challenge", async () => {
      const script = await widget();

      expect(script).toContain("showErrors(form, registry, err.details)");
      expect(script).toContain("resetCaptcha");
    });

    it("applies inline only when asked to, otherwise links to the hosted page", async () => {
      const script = await widget();

      expect(script).toContain('data-apply');
      expect(script).toContain("if (inlineApply)");
    });
  });

  describe("language", () => {
    it("speaks the career site's language with text from the API, every key present in the catalog", async () => {
      const response = await GET(new Request("https://tryjobs.example/embed/widget.js"));
      const script = await response.text();
      expect(script).toContain("learnLanguage(");
      const keys = [...script.matchAll(/T\("([A-Za-z]+)"/g)].map((match) => match[1]);
      expect(keys.length).toBeGreaterThan(25);
      const english = embedWidgetStrings("en");
      for (const key of [...keys, "remote", "hybrid", "onsite"]) {
        expect(english[key], key).toBeTruthy();
      }
      expect(embedWidgetStrings("es").apply).toBe("Postularme");
    });
  });
});

/** Just enough of a page for the widget to load, list jobs and show notices. */
class FakeNode {
  children: FakeNode[] = [];
  attributes: Record<string, string> = {};
  style = { setProperty: () => undefined };
  className = "";
  lang = "";
  value = "";
  private own = "";
  constructor(readonly tag = "div") {}
  get textContent(): string {
    return [this.own, ...this.children.map((child) => child.textContent)].filter(Boolean).join(" ");
  }
  set textContent(text: string) {
    this.own = text;
    this.children = [];
  }
  set innerHTML(_html: string) {
    this.textContent = "";
  }
  appendChild(child: FakeNode) {
    this.children.push(child);
    return child;
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  getAttribute(name: string) {
    return this.attributes[name] ?? null;
  }
}

/** Runs the widget on a page and returns what a visitor and the console see. */
async function visit(input: {
  answer: () => Promise<Response>;
  pageLang?: string;
  attributes?: Record<string, string>;
}) {
  const source = await (await GET(new Request("https://ats.example.com/embed/widget.js"))).text();
  const script = Object.assign(new FakeNode("script"), { src: "https://ats.example.com/embed/widget.js" });
  Object.assign(script.attributes, input.attributes);
  const container = new FakeNode();
  const texts: string[] = [];
  const append = container.appendChild.bind(container);
  container.appendChild = (child) => {
    texts.push(child.textContent);
    return append(child);
  };
  const fetched: string[] = [];
  const consoleError = vi.fn();
  const page = {
    currentScript: script,
    readyState: "complete",
    documentElement: { lang: input.pageLang ?? "" },
    head: new FakeNode("head"),
    getElementById: (id: string) => (id === "tryjobs-jobs-container" ? container : null),
    createElement: (tag: string) => new FakeNode(tag),
    createTextNode: (text: string) => Object.assign(new FakeNode("#text"), { textContent: text }),
  };
  const fetchMock = (url: string) => {
    fetched.push(url);
    return input.answer();
  };
  const FakeOption = function (text: string) {
    return Object.assign(new FakeNode("option"), { textContent: text });
  };
  new Function("document", "window", "fetch", "console", "Option", "navigator", source)(
    page,
    {},
    fetchMock,
    { error: consoleError },
    FakeOption,
    { language: "en-US" },
  );
  await vi.waitFor(() => expect(container.textContent).not.toBe(texts[0]));
  return { container, loading: texts[0], text: container.textContent, fetched, consoleError };
}

const refused = (status: number, message: string) => async () =>
  Response.json({ error: { code: "unauthorized", message } }, { status });

describe("widget on a page", () => {
  const strings = embedWidgetStrings("pt-BR");

  it("says the jobs could not be loaded when the key is refused, never that there are none", async () => {
    const page = await visit({
      answer: refused(401, "This API key has expired."),
      attributes: { "data-pk": "tryjobs_pk_live_expired" },
    });

    expect(page.fetched).toEqual([
      "https://ats.example.com/api/public/v1/jobs?pk=tryjobs_pk_live_expired",
    ]);
    expect(page.text).toBe(strings.rolesUnavailable);
    expect(page.text).not.toContain(strings.noOpenRoles);
    // The reason is for whoever runs the site, not for candidates.
    expect(page.consoleError).toHaveBeenCalledOnce();
    expect(page.consoleError.mock.calls[0]![0]).toContain("HTTP 401");
    expect(page.consoleError.mock.calls[0]![0]).toContain("This API key has expired.");
  });

  it.each([
    ["the server fails", async () => Response.json({ error: {} }, { status: 500 })],
    ["the answer is not from the API", async () => new Response("<html>proxy</html>")],
    ["the network fails", async () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("says so when %s", async (_case, answer) => {
    const page = await visit({ answer });
    expect(page.text).toBe(strings.rolesUnavailable);
    expect(page.consoleError).toHaveBeenCalledOnce();
  });

  it("still says there are no open roles when there are none", async () => {
    const page = await visit({
      answer: async () =>
        Response.json({ data: { language: "pt-BR", ui: strings, board: null, jobs: [] } }),
    });
    expect(page.text).toContain(strings.noOpenRoles);
    expect(page.consoleError).not.toHaveBeenCalled();
  });

  it("explains a single job that cannot be shown", async () => {
    const page = await visit({
      answer: refused(404, "Job not found or not open."),
      attributes: { "data-job": "closed-role" },
    });
    expect(page.fetched[0]).toContain("/api/public/v1/jobs/closed-role");
    expect(page.text).toBe(strings.roleUnavailable);
  });

  it.each([
    ["", "pt-BR"],
    ["pt", "pt-BR"],
    ["en-GB", "en"],
    ["ES", "es"],
    ["nl", "nl-NL"],
    ["ja", "pt-BR"],
  ] as const)("speaks before the API answers: page in %j, text in %s", async (pageLang, locale) => {
    const page = await visit({ answer: refused(500, "Something went wrong."), pageLang });
    expect(page.loading).toBe(embedWidgetStrings(locale).loadingRoles);
    expect(page.text).toBe(embedWidgetStrings(locale).rolesUnavailable);
    expect(page.container.children[0]!.lang).toBe(locale);
  });
});
