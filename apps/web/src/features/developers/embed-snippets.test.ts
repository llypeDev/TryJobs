import ts from "typescript";
import { describe, expect, it } from "vitest";

import {
  buildApiSubmitSnippet,
  buildCspSnippet,
  buildCustomFormSnippet,
  buildHtmlSnippet,
  buildIframeSnippet,
  buildReactSnippet,
  isHexColor,
  normalizeLimit,
  widgetAttributes,
  type ApplyExampleOptions,
  type EmbedOptions,
} from "./embed-snippets";

const base: EmbedOptions = {
  appUrl: "https://ats.example.com",
  theme: "auto",
  height: 640,
};

describe("widgetAttributes", () => {
  it("emits nothing for defaults", () => {
    expect(widgetAttributes(base)).toEqual([]);
  });

  it("emits only attributes the widget reads", () => {
    expect(
      widgetAttributes({
        ...base,
        publishableKey: " tryjobs_pk_live_x ",
        department: "Engineering",
        limit: 500,
        theme: "dark",
        accent: "#5B5BD6",
      }),
    ).toEqual([
      ["pk", "tryjobs_pk_live_x"],
      ["department", "Engineering"],
      ["limit", "100"],
      ["theme", "dark"],
      ["accent", "#5b5bd6"],
    ]);
  });

  it("single job mode drops board-only options", () => {
    expect(
      widgetAttributes({ ...base, jobSlug: "senior-dev", department: "Eng", limit: 3 }),
    ).toEqual([["job", "senior-dev"]]);
  });

  it("ignores invalid accents and limits", () => {
    expect(isHexColor("red")).toBe(false);
    expect(isHexColor("#abc")).toBe(false);
    expect(normalizeLimit(0)).toBeUndefined();
    expect(normalizeLimit(2.9)).toBe(2);
    expect(widgetAttributes({ ...base, accent: "nope" })).toEqual([]);
  });
});

describe("snippets", () => {
  const opts: EmbedOptions = { ...base, theme: "light", department: 'R&D "Labs"' };

  it("html targets the widget route and the default container", () => {
    const html = buildHtmlSnippet(opts);
    expect(html).toContain('<div id="tryjobs-jobs-container"></div>');
    expect(html).toContain('src="https://ats.example.com/embed/widget.js"');
    expect(html).toContain('data-theme="light"');
    expect(html).toContain('data-department="R&amp;D &quot;Labs&quot;"');
    expect(html).toMatch(/defer\n><\/script>/);
  });

  it("iframe embeds the same script inside an escaped srcdoc", () => {
    const iframe = buildIframeSnippet(opts);
    expect(iframe).toContain("height:640px");
    expect(iframe).toContain("srcdoc=");
    expect(iframe).toContain("src=&quot;https://ats.example.com/embed/widget.js&quot;");
    // the srcdoc attribute value must not contain a raw double quote
    const value = /srcdoc="([^]*?)"\n>/.exec(iframe)?.[1] ?? "";
    expect(value).not.toContain('"');
    expect(value).toContain("embed/widget.js");
  });

  it("react sets the same data attributes via dataset", () => {
    const react = buildReactSnippet({ ...opts, accent: "#112233" });
    expect(react).toContain('script.src = "https://ats.example.com/embed/widget.js"');
    expect(react).toContain('script.dataset.theme = "light"');
    expect(react).toContain('script.dataset.accent = "#112233"');
    expect(react).toContain('id="tryjobs-jobs-container"');
  });

  it("csp lists the origin for scripts and API calls", () => {
    expect(buildCspSnippet("https://ats.example.com")).toBe(
      "script-src https://ats.example.com;\nconnect-src https://ats.example.com;",
    );
  });
});

// That the HTML example takes an application is proven in a browser, by
// e2e/apply-example.spec.ts.
describe("build-your-own form examples", () => {
  const example: ApplyExampleOptions = {
    appUrl: "https://ats.example.com",
    workspaceSlug: "acme",
    jobSlug: "analista-de-sistemas",
    siteText: {
      roleUnavailable: "Esta vaga não está disponível no momento.",
      unsupportedResume: "Envie o currículo em PDF, DOC ou DOCX.",
    },
    comments: { slug: "1", calls: "2", resume: "3", fullForm: "4", errors: "5", consent: "6" },
  };

  /** The code inside the page's one script, which must be all the script there is. */
  function scriptOf(html: string): string {
    const parts = /^<form [^>]*><\/form>\n<script type="module">\n([^]*)\n<\/script>$/.exec(html);
    expect(parts).not.toBeNull();
    expect(parts![1]).not.toMatch(/<\/script/i);
    return parts![1]!;
  }

  function syntaxErrors(code: string): string[] {
    const { diagnostics } = ts.transpileModule(code, {
      reportDiagnostics: true,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
    });
    return (diagnostics ?? []).map((item) => ts.flattenDiagnosticMessageText(item.messageText, " "));
  }

  it("names the workspace in every call, or the key when there is one", () => {
    for (const build of [buildCustomFormSnippet, buildApiSubmitSnippet]) {
      expect(build(example)).toContain('const access = "?workspace=acme";');
      const withKey = build({ ...example, publishableKey: " tryjobs_pk_live_x " });
      expect(withKey).toContain('const access = "?pk=tryjobs_pk_live_x";');
      expect(withKey).not.toContain("?workspace=");
    }
  });

  it("is valid code whatever is typed as the job slug", () => {
    for (const jobSlug of [example.jobSlug, `"; alert(1); //`, "</script><script>alert(1)</script>"]) {
      const options = { ...example, jobSlug };
      const script = scriptOf(buildCustomFormSnippet(options));
      expect(syntaxErrors(script)).toEqual([]);
      expect(syntaxErrors(buildApiSubmitSnippet(options))).toEqual([]);
      const slug = /const slug = (".*"); \/\/ 1$/m.exec(script)?.[1] ?? "null";
      expect(JSON.parse(slug)).toBe(jobSlug);
    }
  });
});
