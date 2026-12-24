/**
 * Opens every page of the built site in a browser, in both themes, on a small
 * laptop and on a phone. Fails when a page breaks, logs an error, asks for a
 * file that does not exist or is wider than the screen.
 *
 *   pnpm --filter @tryjobs/design-system build:site
 *   pnpm --filter @tryjobs/design-system check:site [folder for screenshots]
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/public/design-system");
const shots = process.argv[2] && path.resolve(process.argv[2]);
const WORKERS = 6;
const LAPTOP = { width: 1366, height: 620 };
const PHONE = { width: 390, height: 780 };
/** The error page example logs the error it was given. */
const EXPECTED = /Exemplo de falha/;

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain" };

if (!existsSync(path.join(site, "index.json"))) throw new Error("Build the site first: pnpm --filter @tryjobs/design-system build:site");

// Under the same path as in the product, so a link that only works at the root fails here.
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const file = path.join(site, decodeURIComponent(pathname.replace(/^\/design-system/, "")));
  if (!pathname.startsWith("/design-system/") || !file.startsWith(site) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const pages = Object.values(JSON.parse(readFileSync(path.join(site, "index.json"), "utf8")).entries).filter((entry) => entry.type === "docs");
const queue = pages.flatMap((page) => ["light", "dark"].map((theme) => ({ page, theme })));
const problems = [];
if (shots) mkdirSync(shots, { recursive: true });

/**
 * What does not fit: anything past the edge of the screen, and any example
 * wider than its frame. The page itself never scrolls sideways (the product
 * clips it), so the size of the document would not tell.
 */
function widest() {
  const name = (element) => `<${element.tagName.toLowerCase()} class="${(element.getAttribute("class") ?? "").slice(0, 80)}">`;
  const boxed = (element) => {
    for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) if (getComputedStyle(box).overflowX !== "visible") return true;
    return false;
  };
  const limit = document.documentElement.clientWidth;
  const outside = [...document.body.querySelectorAll("*")].find((element) => {
    const { left, right, width } = element.getBoundingClientRect();
    if (width === 0 || (right <= limit + 1 && left >= -1)) return false;
    // Text only for screen readers, and the link icon that shows beside a title.
    return element.checkVisibility({ opacityProperty: true }) && getComputedStyle(element).position !== "absolute" && !boxed(element);
  });
  if (outside) return name(outside);
  for (const frame of document.querySelectorAll(".docs-story")) {
    const edge = frame.getBoundingClientRect();
    const cut = [...frame.querySelectorAll("[id^='story--'] *")].find((element) => {
      const { left, right, width } = element.getBoundingClientRect();
      if (width === 0 || (right <= edge.right + 1 && left >= edge.left - 1)) return false;
      for (let box = element.parentElement; box && box !== frame; box = box.parentElement) if (getComputedStyle(box).overflowX !== "visible") return false;
      return true;
    });
    if (cut) return `example ${name(cut)}`;
  }
  return null;
}

async function visit(tab, { page, theme }) {
  const report = (what) => problems.push(`${page.title} (${theme}): ${what}`);
  const onConsole = (message) => message.type() === "error" && !EXPECTED.test(message.text()) && report(`console: ${message.text().slice(0, 300)}`);
  const onError = (error) => report(`error: ${error.message.slice(0, 300)}`);
  const onResponse = (response) => response.status() >= 400 && report(`${response.status()} ${response.url().replace(origin, "")}`);
  tab.on("console", onConsole).on("pageerror", onError).on("response", onResponse);
  try {
    await tab.setViewportSize(LAPTOP);
    await tab.goto(`${origin}/design-system/iframe.html?viewMode=docs&id=${encodeURIComponent(page.id)}&globals=theme:${theme}`);
    await tab.locator(".sbdocs-content h1").first().waitFor({ timeout: 20_000 });
    // Every example has drawn something, in the page or in a frame of its own.
    await tab.waitForFunction(() => document.fonts.status === "loaded" && [...document.querySelectorAll(".docs-story")].every((frame) => frame.querySelector("[id^='story--'] *, iframe")), undefined, { timeout: 20_000 });
    await tab.waitForTimeout(250);
    if (!(await tab.evaluate((name) => document.documentElement.classList.contains(name), theme))) report("the theme was not applied");
    if (await tab.locator(".sb-errordisplay").isVisible()) report("an example failed to render");
    // What fits does not depend on the theme, so the phone is only for one of them.
    for (const [name, size] of Object.entries(theme === "light" || shots ? { laptop: LAPTOP, phone: PHONE } : { laptop: LAPTOP })) {
      await tab.setViewportSize(size);
      await tab.waitForTimeout(80);
      const overflow = await tab.evaluate(widest);
      if (overflow) report(`does not fit the ${name}: ${overflow}`);
      if (shots) await tab.screenshot({ path: path.join(shots, `${page.id}.${theme}.${name}.png`), fullPage: true });
    }
  } catch (error) {
    report(error.message.split("\n")[0]);
  } finally {
    tab.off("console", onConsole).off("pageerror", onError).off("response", onResponse);
  }
}

const browser = await chromium.launch();
await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    const context = await browser.newContext({ locale: "pt-BR" });
    const tab = await context.newPage();
    for (let next = queue.shift(); next; next = queue.shift()) await visit(tab, next);
  }),
);
await browser.close();
server.close();

if (problems.length > 0) {
  console.error(`${problems.length} problems:\n${[...new Set(problems)].map((problem) => `- ${problem}`).join("\n")}`);
  process.exit(1);
}
console.log(`${pages.length} pages, both themes, laptop and phone: no problems`);
