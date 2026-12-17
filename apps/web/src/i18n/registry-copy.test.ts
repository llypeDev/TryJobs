import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/features/workspaces/context", () => ({ getWorkspaceContext: vi.fn() }));
vi.mock("@tryjobs/db", () => ({ db: {} }));

import en from "../../messages/en.json";
import pt from "../../messages/pt-BR.json";
import { DEFAULT_REJECTION_REASONS } from "@/features/rejection-reasons/shared";
import { BUILTIN_ROLE_DESCRIPTIONS, PERMISSION_GROUPS } from "@/features/workspaces/permissions";

/**
 * Some registries keep their English text in code, for the API and the MCP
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
    expect(en.labels.rejectionReasons.defaults).toEqual(
      Object.fromEntries(DEFAULT_REJECTION_REASONS.map(({ code, label }) => [code, label])),
    );
    expect(pt.labels.rejectionReasons.defaults.not_enough_experience).toBe("Experiência insuficiente");
  });
});
