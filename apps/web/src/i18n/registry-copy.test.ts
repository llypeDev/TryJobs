import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/features/workspaces/context", () => ({ getWorkspaceContext: vi.fn() }));
vi.mock("@tryjobs/db", () => ({ db: {} }));

import { BUILT_IN_STAGE_NAMES } from "@tryjobs/db/stage-kind";

import en from "../../messages/en.json";
import pt from "../../messages/pt-BR.json";
import { DEFAULT_REJECTION_REASONS } from "@/features/rejection-reasons/shared";
import { BUILTIN_ROLE_DESCRIPTIONS, PERMISSION_GROUPS } from "@/features/workspaces/permissions";
import { WEBHOOK_EVENTS, eventNotificationKey } from "@/server/webhooks/events";

/**
 * Some registries keep their text in code, for the database, the API and the MCP
 * tools, and show the catalog entry in the app. A new entry without a catalog
 * key would print the key on the screen, so both must list the same things.
 */
describe("registries with translated copy", () => {
  it("covers every permission, group and role description", () => {
    const { groups, items, roleDescriptions } = en.labels.permissions;
    expect(groups).toEqual(Object.fromEntries(PERMISSION_GROUPS.map((group) => [group.id, group.label])));
    expect(items).toEqual(
      Object.fromEntries(
        PERMISSION_GROUPS.flatMap((group) => group.permissions).map(({ key, label, hint }) => [
          key,
          hint ? { label, hint } : { label },
        ]),
      ),
    );
    expect(roleDescriptions).toEqual(BUILTIN_ROLE_DESCRIPTIONS);
  });

  it("covers every default rejection reason", () => {
    expect(pt.labels.rejectionReasons.defaults).toEqual(
      Object.fromEntries(DEFAULT_REJECTION_REASONS.map(({ code, label }) => [code, label])),
    );
    expect(en.labels.rejectionReasons.defaults).toEqual(
      Object.fromEntries(DEFAULT_REJECTION_REASONS.map(({ code, english }) => [code, english])),
    );
  });

  it("titles the notification of every event", () => {
    for (const catalog of [en, pt]) {
      const titled = Object.keys(catalog.labels.notifications);
      expect(titled).toEqual(expect.arrayContaining(WEBHOOK_EVENTS.map(eventNotificationKey)));
    }
  });

  it("covers every built-in stage name", () => {
    const names = Object.entries(BUILT_IN_STAGE_NAMES);
    expect(pt.labels.pipeline.stages).toEqual(Object.fromEntries(names.map(([kind, { name }]) => [kind, name])));
    expect(en.labels.pipeline.stages).toEqual(Object.fromEntries(names.map(([kind, { english }]) => [kind, english])));
  });
});
