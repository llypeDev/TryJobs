import { describe, expect, it } from "vitest";

import { loadRegistry, NAMESPACE } from "../scripts/build-registry.mjs";

const { items, left } = await loadRegistry();
const code = items.flatMap((item) => (item.files ?? []).map((file) => ({ item, ...file })));

describe("component catalog", () => {
  it("has every item another one needs", () => {
    const names = new Set(items.map((item) => `${NAMESPACE}/${item.name}`));
    expect(names.size).toBe(items.length);
    const missing = items.flatMap((item) => (item.registryDependencies ?? []).filter((name) => !names.has(name)).map((name) => `${item.name} needs ${name}`));
    expect(missing).toEqual([]);
  });

  it("carries every file its code imports", () => {
    const targets = new Set(code.map((file) => file.target.replace(/^@ui/, "@/components/ui").replace(/^@components/, "@/components").replace(/^@(lib|hooks)/, "@/$1").replace(/\.\w+$/, "")));
    const imported = code.flatMap(({ item, content }) => [...content.matchAll(/(?:from|import)\s*\(?\s*["'](@\/[^"']+)["']/g)].map(([, path]) => ({ item: item.name, path })));
    expect(imported.length).toBeGreaterThan(50);
    expect(imported.filter(({ path }) => !targets.has(path))).toEqual([]);
  });

  it("does not depend on Next.js or on TryJobs packages", () => {
    const foreign = code.filter(({ content }) => /from ["'](next(\/|["'])|next-intl|@tryjobs\/)/.test(content)).map(({ path }) => path);
    expect(foreign).toEqual([]);
    expect(items.flatMap((item) => item.dependencies ?? []).filter((name) => /^(next|next-intl)@|workspace:|undefined/.test(name))).toEqual([]);
  });

  it("leaves out only what needs the TryJobs server", () => {
    // Anything new here is a component other systems can no longer install.
    expect(left.map((item) => item.name).sort()).toEqual(["file-dropzone", "logo-upload", "pipeline-spine", "status-badge", "subject-row"]);
  });
});
