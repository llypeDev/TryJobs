/**
 * Builds the copy-paste snippets for the careers widget served from
 * `/embed/widget.js`. Attribute names mirror the widget's own contract
 * (data-pk, data-job, data-theme, data-accent, data-department, data-limit,
 * data-container); keep both in sync.
 */

export type EmbedTheme = "auto" | "light" | "dark";

export type EmbedOptions = {
  appUrl: string;
  /** Publishable key; omitted from the markup when empty. */
  publishableKey?: string;
  /** Render a single job instead of the board. */
  jobSlug?: string;
  department?: string;
  theme: EmbedTheme;
  /** `#rrggbb`; ignored when invalid so the workspace brand colour applies. */
  accent?: string;
  /** Max roles in the board (1-100). */
  limit?: number;
  /** Iframe height in px. */
  height: number;
};

export const CONTAINER_ID = "tryjobs-jobs-container";

export function isHexColor(value: string | undefined): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export function normalizeLimit(value: number | undefined): number | undefined {
  if (!value || !Number.isFinite(value) || value < 1) return undefined;
  return Math.min(Math.floor(value), 100);
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Ordered [name, value] attribute pairs, without the `data-` prefix. */
export function widgetAttributes(options: EmbedOptions): Array<[string, string]> {
  const attrs: Array<[string, string]> = [];
  const pk = options.publishableKey?.trim();
  if (pk) attrs.push(["pk", pk]);
  const job = options.jobSlug?.trim();
  if (job) {
    attrs.push(["job", job]);
  } else {
    const department = options.department?.trim();
    if (department) attrs.push(["department", department]);
    const limit = normalizeLimit(options.limit);
    if (limit) attrs.push(["limit", String(limit)]);
  }
  if (options.theme !== "auto") attrs.push(["theme", options.theme]);
  if (isHexColor(options.accent)) attrs.push(["accent", options.accent.toLowerCase()]);
  return attrs;
}

function scriptTag(options: EmbedOptions, indent = ""): string {
  const lines = [
    `${indent}<script`,
    `${indent}  src="${escapeAttr(options.appUrl)}/embed/widget.js"`,
    ...widgetAttributes(options).map(
      ([name, value]) => `${indent}  data-${name}="${escapeAttr(value)}"`,
    ),
    `${indent}  defer`,
    `${indent}></script>`,
  ];
  return lines.join("\n");
}

export function buildHtmlSnippet(options: EmbedOptions): string {
  return `<div id="${CONTAINER_ID}"></div>\n${scriptTag(options)}`;
}

/** The standalone document the iframe (and the live preview) renders. */
export function buildFrameDocument(
  options: EmbedOptions,
  frame: { background: string; color: string },
): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>body{margin:16px;font:14px/1.5 system-ui,sans-serif;background:${frame.background};color:${frame.color}}</style>
</head>
<body>
<div id="${CONTAINER_ID}"></div>
${scriptTag(options)}
</body>
</html>`;
}

export function frameColors(theme: EmbedTheme): { background: string; color: string } {
  return theme === "dark"
    ? { background: "#18181b", color: "#fafafa" }
    : { background: "#ffffff", color: "#18181b" };
}

function escapeSrcdoc(html: string): string {
  return html.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

export function buildIframeSnippet(options: EmbedOptions): string {
  const doc = buildFrameDocument(options, frameColors(options.theme));
  return `<iframe
  title="Careers"
  style="width:100%;height:${Math.round(options.height)}px;border:0"
  sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms"
  srcdoc="${escapeSrcdoc(doc)}"
></iframe>`;
}

export function buildReactSnippet(options: EmbedOptions): string {
  const attrs = widgetAttributes(options);
  const lines = [
    `    script.src = "${options.appUrl}/embed/widget.js";`,
    ...attrs.map(
      ([name, value]) => `    script.dataset.${name} = ${JSON.stringify(value)};`,
    ),
  ];
  return `"use client";

import { useEffect, useRef } from "react";

export function CareersWidget() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = container.current;
    const script = document.createElement("script");
${lines.join("\n")}
    document.body.appendChild(script);
    return () => {
      script.remove();
      if (node) node.innerHTML = "";
    };
  }, []);

  return <div id="${CONTAINER_ID}" ref={container} />;
}`;
}

export function buildCspSnippet(appUrl: string): string {
  return `script-src ${appUrl};\nconnect-src ${appUrl};`;
}

/** What the two "build your own form" examples are filled in with. */
export type ApplyExampleOptions = {
  appUrl: string;
  /** Names the workspace in every call when there is no key. */
  workspaceSlug: string;
  publishableKey?: string;
  jobSlug: string;
  /** What applicants read, in the career site's language. The rest comes from the API. */
  siteText: { roleUnavailable: string; unsupportedResume: string };
  /** Code comments, in the reader's language. */
  comments: {
    slug: string;
    calls: string;
    resume: string;
    fullForm: string;
    errors: string;
    consent: string;
  };
};

/** A string literal that is also safe inside an HTML `<script>`. */
function literal(value: string): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/** The query every public API call carries: the key, or else the workspace. */
function accessQuery({ publishableKey, workspaceSlug }: ApplyExampleOptions): string {
  const pk = publishableKey?.trim();
  return pk
    ? `?pk=${encodeURIComponent(pk)}`
    : `?workspace=${encodeURIComponent(workspaceSlug)}`;
}

/** By extension, because browsers leave `file.type` empty for some of these. */
const RESUME_TYPES = `const resumeTypes = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  json: "application/json",
};`;

/**
 * Build-your-own apply form against the public API (no widget). It draws what
 * the job asks for, so it keeps working when the job's form changes, and sends
 * people to the full form when the job needs something it does not cover.
 */
export function buildCustomFormSnippet(options: ApplyExampleOptions): string {
  const { comments } = options;
  const script = `const api = ${literal(`${options.appUrl}/api/public/v1`)};
const access = ${literal(accessQuery(options))};
const slug = ${literal(options.jobSlug)}; // ${comments.slug}
const form = document.getElementById("tryjobs-apply");
${RESUME_TYPES}

const failure = (message, fields) => Object.assign(new Error(message), { fields });

// ${comments.calls}
async function call(path, body) {
  const response = await fetch(api + path + access, body && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const { data, error } = await response.json();
  if (!response.ok) throw failure(error.message, error.details);
  return data;
}

const { job, applicationConfig, captchaProvider, ui } = await call("/jobs/" + slug).catch((error) => {
  form.textContent = ${literal(options.siteText.roleUnavailable)};
  throw error;
});
const { sections, questions, legalConfigured, consentText } = applicationConfig;
const { personal, profile, details } = sections;

function addField({ name, label, description, type, required, options, placeholder, minLength }) {
  const row = form.appendChild(document.createElement("p"));
  if (type === "info") {
    row.textContent = [label, description].filter(Boolean).join("\\n");
    return;
  }
  const input = document.createElement(["select", "textarea"].includes(type) ? type : "input");
  Object.assign(input, { name, required });
  if (placeholder) input.placeholder = placeholder;
  if (minLength) input.minLength = minLength;

  const line = document.createElement("label");
  if (type === "consent") {
    Object.assign(input, { type: "checkbox", value: "agree" });
    line.append(input, " " + (description || label));
    row.append(description && label ? label + "\\n" : "", line);
    return;
  }
  if (type === "select") {
    input.append(new Option(ui.select, ""), ...options.map((option) => new Option(option, option)));
  } else if (type !== "textarea") {
    input.type = type;
  }
  if (type === "file") input.accept = Object.keys(resumeTypes).map((ext) => "." + ext).join();
  line.append(label + (required ? " *" : "") + "\\n", input);
  row.append(line);
}

// ${comments.resume}
async function uploadResume(file) {
  if (!file?.size) return { resumeKey: "" };
  const contentType = resumeTypes[file.name.split(".").pop().toLowerCase()];
  if (!contentType) throw failure("Unsupported file", { resumeKey: [ui.unsupportedResume] });
  const { uploadUrl, fileUrl, key } = await call("/resume/presign", {
    filename: file.name,
    contentType,
    contentLength: file.size,
  });
  const headers = { "Content-Type": contentType };
  const upload = await fetch(uploadUrl, { method: "PUT", headers, body: file });
  if (!upload.ok) throw failure("The upload was refused: HTTP " + upload.status);
  return {
    resumeUrl: fileUrl,
    resumeKey: key,
    resumeFileName: file.name,
    resumeFileType: contentType,
    resumeFileSize: file.size,
  };
}

const fullForm = Object.assign(document.createElement("a"), {
  href: job.hostedApplyUrl,
  target: "_blank",
  rel: "noopener",
  textContent: ui.openHostedForm,
});

// ${comments.fullForm}
const notCovered = [personal.photo, profile.education, profile.experience];
if (captchaProvider || notCovered.some((field) => field?.visibility === "required")) {
  form.append(ui.needsHostedForm + "\\n", fullForm);
} else {
  const always = { visibility: "required" };
  for (const [name, label, type, { visibility }] of [
    ["firstName", ui.firstName, "text", always],
    ["lastName", ui.lastName, "text", always],
    ["email", ui.email, "email", always],
    ["phone", ui.phone, "tel", personal.phone],
    ["headline", ui.headline, "text", personal.headline],
    ["address", ui.location, "text", personal.address],
    ["resumeKey", ui.resume, "file", profile.resume],
    ["linkedinUrl", "LinkedIn", "url", profile.linkedinUrl],
    ["githubUrl", "GitHub", "url", profile.githubUrl],
    ["websiteUrl", ui.website, "url", profile.websiteUrl],
    ["coverLetter", ui.coverLetter, "textarea", details.coverLetter],
  ]) {
    if (visibility !== "disabled") {
      addField({ name, label, type, required: visibility === "required" });
    }
  }
  for (const question of questions) addField({ ...question, name: "question:" + question.id });
  addField(
    legalConfigured
      ? { name: "consentGiven", type: "consent", description: consentText, required: true }
      : { type: "info", description: consentText },
  );

  const button = Object.assign(document.createElement("button"), {
    textContent: ui.submitApplication,
  });
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  form.append(button, " ", fullForm, status);

  form.addEventListener("input", (event) => event.target.setCustomValidity(""));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = ui.submitting;
    try {
      const values = {};
      const questionAnswers = {};
      for (const [name, value] of new FormData(form)) {
        const questionId = name.split("question:")[1];
        if (questionId) questionAnswers[questionId] = value;
        else values[name] = value;
      }
      await call("/jobs/" + slug + "/applications", {
        ...values,
        ...(await uploadResume(values.resumeKey)),
        consentGiven: Boolean(values.consentGiven),
        questionAnswers,
      });
      form.replaceChildren(status);
      status.textContent = ui.applicationReceived;
    } catch (error) {
      console.error(error);
      // ${comments.errors}
      for (const [name, [message]] of Object.entries(error.fields ?? {})) {
        const { elements } = form;
        const input = elements.namedItem(name) ?? elements.namedItem("question:" + name);
        input?.setCustomValidity(message);
      }
      status.textContent = form.reportValidity() ? ui.submitFailed : ui.checkFields;
      button.disabled = false;
    }
  });
}`;
  return `<form id="tryjobs-apply" style="white-space: pre-line"></form>
<script type="module">
${script.replace(/^(?=.)/gm, "  ")}
</script>`;
}

/** The same submission as typed functions, for a form built in a framework. */
export function buildApiSubmitSnippet(options: ApplyExampleOptions): string {
  const { comments } = options;
  return `const api = ${literal(`${options.appUrl}/api/public/v1`)};
const access = ${literal(accessQuery(options))};
const slug = ${literal(options.jobSlug)}; // ${comments.slug}
${RESUME_TYPES.replace("resumeTypes =", "resumeTypes: Record<string, string> =")}

// ${comments.errors}
export class ApplicationError extends Error {
  fields: Record<string, string[]>;
  constructor(message: string, fields: Record<string, string[]> = {}) {
    super(message);
    this.fields = fields;
  }
}

// ${comments.calls}
async function call<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(api + path + access, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const { data, error } = await response.json();
  if (!response.ok) throw new ApplicationError(error.message, error.details);
  return data;
}

// ${comments.resume}
async function uploadResume(file: File) {
  const contentType = resumeTypes[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!contentType) {
    throw new ApplicationError("Unsupported file", {
      resumeKey: [${literal(options.siteText.unsupportedResume)}],
    });
  }
  const { uploadUrl, fileUrl, key } = await call<{
    uploadUrl: string;
    fileUrl: string;
    key: string;
  }>("/resume/presign", { filename: file.name, contentType, contentLength: file.size });
  const headers = { "Content-Type": contentType };
  const upload = await fetch(uploadUrl, { method: "PUT", headers, body: file });
  if (!upload.ok) throw new ApplicationError("The upload was refused: HTTP " + upload.status);
  return {
    resumeUrl: fileUrl,
    resumeKey: key,
    resumeFileName: file.name,
    resumeFileType: contentType,
    resumeFileSize: file.size,
  };
}

export async function submitApplication({ resume, ...fields }: {
  firstName: string;
  lastName: string;
  email: string;
  resume?: File;
  questionAnswers?: Record<string, string>; // { [question.id]: answer }
  consentGiven?: boolean; // ${comments.consent}
}) {
  await call("/jobs/" + slug + "/applications", {
    ...fields,
    ...(resume && (await uploadResume(resume))),
  });
}`;
}
