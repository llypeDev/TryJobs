/**
 * Reads the product stylesheet, `apps/web/src/app/globals.css`, and returns the
 * parts another system needs besides the tokens: the names the components use,
 * the base rules and the animations. Everything here is copied from the
 * product at build time, so there is nothing to keep in step by hand.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import postcss from "postcss";

const here = path.dirname(fileURLToPath(import.meta.url));
const stylesheet = path.resolve(here, "../../web/src/app/globals.css");
const effectsFile = path.resolve(here, "../src/motion/effects.css");

/** Parts of the product that are not the design system; the sheen goes with the animations. */
const NOT_SHARED = /^(color-)?(board|portal-sidebar|sidebar)(-|$)|^skeleton-sheen$/;

const parse = (file) => postcss.parse(readFileSync(file, "utf8").replace(/\r/g, ""));
const isReduced = (node) => node.type === "atrule" && node.name === "media" && /prefers-reduced-motion:\s*reduce/.test(node.params);

function declarations(nodes) {
  const found = {};
  for (const node of nodes) {
    node.each((child) => {
      if (child.type === "decl" && child.prop.startsWith("--")) found[child.prop.slice(2)] = child.value.replace(/\s+/g, " ").trim();
    });
  }
  return found;
}

const without = (values, skip) => Object.fromEntries(Object.entries(values).filter(([name]) => !skip.has(name) && !NOT_SHARED.test(name)));

/**
 * `--primary`, `--muted`, `--sage` and the other names the components use for a
 * token, per theme, plus the whole Tailwind theme.
 */
export function readTheme(tokenNames) {
  const css = parse(stylesheet);
  const rules = (test) => css.nodes.filter((node) => node.type === "rule" && test(node.selector));
  const known = new Set(tokenNames);
  // `--text-page` is a token and a Tailwind key; the theme needs its own copy.
  return {
    light: without(declarations(rules((selector) => /^(:root(,\s*\.light)?)$/.test(selector))), known),
    dark: without(declarations(rules((selector) => selector === ".dark")), known),
    theme: without(declarations(css.nodes.filter((node) => node.type === "atrule" && node.name === "theme")), new Set()),
  };
}

const BASE = ["*", "a", ".font-display", ".font-chrome", ".type-col-head", ".tabular", "th,\n  td"];

/** Element defaults and the few text classes the components rely on. */
export function readBase() {
  const layer = parse(stylesheet).nodes.find((node) => node.type === "atrule" && node.name === "layer" && node.params === "base");
  return layer.nodes
    .filter((node) => node.type === "rule" && (BASE.includes(node.selector) || node.selector.startsWith("button:not(:disabled)")))
    .map((node) => {
      const copy = node.clone();
      copy.walkComments((comment) => comment.remove());
      return copy;
    });
}

/** The product classes worth reusing. `effects.css` adds the ones it lacks. */
const CLASSES = [
  "stagger-in",
  "animate-tab-in",
  "animate-empty-state",
  "animate-segment-fill",
  "skeleton-shimmer",
  "animate-shimmer",
  "checkmark-anim",
  "drag-pickup",
  "spotlight-item-enter",
];

function animations(css, classes) {
  const uses = (selector) => classes.some((name) => new RegExp(`\\.${name}(?![\\w-])`).test(selector));
  const kept = [];
  for (const node of css.nodes) {
    if (node.type === "rule") {
      const sheen = node.nodes.some((child) => child.prop === "--skeleton-sheen");
      if (uses(node.selector) || (sheen && classes.includes("skeleton-shimmer"))) kept.push(node.clone());
    }
    if (isReduced(node)) {
      const copy = node.clone();
      const global = node.nodes.some((child) => child.selector?.startsWith("*"));
      if (!global) {
        copy.each((rule) => {
          rule.selectors = rule.selectors.filter(uses);
          if (!uses(rule.selector)) rule.remove();
        });
      }
      if (copy.nodes.length > 0) kept.push(copy);
    }
  }
  const text = kept.map(String).join("\n");
  const keyframes = css.nodes.filter((node) => node.type === "atrule" && node.name === "keyframes" && new RegExp(`animation:\\s*${node.params}\\b`).test(text));
  return [...keyframes, ...kept].map((node) => {
    const copy = node.clone();
    copy.walkComments((comment) => comment.remove());
    copy.raws.before = "\n\n";
    return copy;
  });
}

/** Every reusable animation, with its reduced-motion rule. */
export function readMotion() {
  const product = animations(parse(stylesheet), CLASSES);
  const effects = parse(effectsFile).nodes.filter((node) => node.type !== "comment");
  // The product's global guard is its last block and has to stay last.
  const guard = product.findIndex((node) => isReduced(node) && node.nodes.some((child) => child.selector?.startsWith("*")));
  return [...product.slice(0, guard), ...effects, ...product.slice(guard)];
}

export const toText = (nodes) => nodes.map((node) => String(node).trim()).join("\n\n");
