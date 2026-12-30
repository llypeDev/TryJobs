import { randomUUID } from "node:crypto";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, like } from "drizzle-orm";

import {
  auditLogs,
  customRoles,
  db,
  invitation,
  member,
  orgImports,
  orgPeople,
  orgUnits,
  session,
  user,
  type OrgImportSummary,
} from "@tryjobs/db";

import type { LoadAccessReview } from "@/features/org-chart/access-shared";
import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

const ctx = vi.hoisted(() => ({ workspaceId: "", userId: "", memberId: "", roleKey: "owner" }));
const mocks = vi.hoisted(() => ({ sendWorkspaceEmail: vi.fn(), getSession: vi.fn() }));

vi.mock("@/features/workspaces/context", () => {
  const context = async () => ({
    organization: { id: ctx.workspaceId, name: "Acme", slug: "acme" },
    user: { id: ctx.userId, email: "actor@example.test", name: "Actor", image: null },
    membership: { id: ctx.memberId, role: ctx.roleKey },
    role: ctx.roleKey,
    roleKey: ctx.roleKey,
    session: {},
  });
  return { getWorkspaceContext: vi.fn(context), getWorkspaceContextOrNull: vi.fn(context) };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("next-intl/server", async () => (await import("@/test-support/intl-server-mock")).intlServerMock);
vi.mock("@/lib/email", () => ({ sendWorkspaceEmail: mocks.sendWorkspaceEmail }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));

import { POST as importChart } from "@/app/api/org-chart/import/route";
import {
  findInviteesAction,
  getInviteChartAction,
  listWaitingInviteesAction,
  searchInviteesAction,
} from "@/features/org-chart/invitee-actions";
import { listOrgLinkableMembers } from "@/features/org-chart/data";
import { listInvitedNames } from "@/features/org-chart/invitees";
import { deactivateScimUser } from "@/server/scim/service";

import {
  acceptWorkspaceInvitationAction,
  inviteWorkspaceMembersAction,
  resendWorkspaceInvitationAction,
  resendWorkspaceInvitationsAction,
  updateMemberAccessAction,
} from "./actions";
import { getInvitationById } from "./data";
import type { Permission } from "./permissions";

/** Two stores and a head office. The employee number is how each person is written below. */
const PEOPLE = [
  { id: "0012", name: "MARA EXAMPLE", jobTitle: "Store Manager", unitId: "1.s1" },
  { id: "13", name: "Milo Example", jobTitle: "Store Manager", unitId: "1.s2.sales" },
  { id: "14", name: "Sam Example", jobTitle: "Sales Consultant", unitId: "1.s1" },
  { id: "20", name: "Rita Example", jobTitle: "Regional Manager II", unitId: "1.hq" },
  { id: "21", name: "Olga Example", jobTitle: "HR Partner", unitId: "1.hq", email: "olga@example.test" },
  { id: "22", name: "Ada Example", jobTitle: "HR Lead", unitId: "1.hq" },
];
type Person = (typeof PEOPLE)[number]["id"];

const chartOf = (people: { id: string; name: string; unitId: string }[]) => ({
  source: "Synthetic",
  units: [
    { id: "1", name: "Acme" },
    { id: "1.hq", parentId: "1", name: "Head office", kind: "branch" },
    { id: "1.s1", parentId: "1", name: "Store 1", kind: "branch" },
    { id: "1.s2", parentId: "1", name: "Store 2", kind: "branch" },
    { id: "1.s2.sales", parentId: "1.s2", name: "Sales" },
  ],
  people,
});
const without = (...gone: Person[]) => chartOf(PEOPLE.filter((person) => !gone.includes(person.id)));

describe.skipIf(!runPipelineIntegration)("accounts of people on the org chart (database)", () => {
  let fx: PipelineFixture;
  const tag = randomUUID().slice(0, 8);
  const roles = { manager: `manager-${tag}`, regional: `regional-${tag}`, desk: `desk-${tag}` };
  const people: Record<string, string> = {};
  const address = (name: string) => `${name}-${tag}@example.test`;
  const userOf = (name: string) => `${name}-${tag}`;
  const memberOf = (name: string) => `member-${name}-${tag}`;

  const as = (name: "ada" | "bo" | "lee", roleKey: string) => {
    Object.assign(ctx, {
      workspaceId: fx.workspaceId,
      userId: userOf(name),
      memberId: memberOf(name),
      roleKey,
    });
  };

  async function post(chart: unknown, query = "") {
    const response = await importChart(
      new NextRequest(`http://localhost/api/org-chart/import${query}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(chart),
      }),
    );
    return { status: response.status, body: await response.json() };
  }
  const review = async (chart: unknown): Promise<LoadAccessReview> =>
    (await post(chart, "?check=1")).body.review;
  const load = async (chart: unknown, query = ""): Promise<OrgImportSummary> => {
    const { status, body } = await post(chart, query);
    expect(status).toBe(200);
    return body.summary;
  };

  async function addAccount(name: string, role = "recruiter") {
    await addUser(name);
    await db.insert(member).values({
      id: memberOf(name),
      organizationId: fx.workspaceId,
      userId: userOf(name),
      role,
      createdAt: new Date(),
    });
  }
  async function addUser(name: string) {
    await db.insert(user).values({
      id: userOf(name),
      name,
      email: address(name),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  const link = (person: Person, name: string | null) =>
    db
      .update(orgPeople)
      .set({ memberId: name ? memberOf(name) : null })
      .where(eq(orgPeople.id, people[person]!));
  const memberOfPerson = async (person: Person) => {
    const [row] = await db
      .select({ memberId: orgPeople.memberId })
      .from(orgPeople)
      .where(eq(orgPeople.id, people[person]!));
    return row!.memberId;
  };
  const accountOf = async (name: string) => {
    const [row] = await db
      .select({ status: member.status, left: member.leftOrgChartAt })
      .from(member)
      .where(eq(member.id, memberOf(name)));
    return { status: row!.status, left: row!.left !== null };
  };
  const invite = (rows: { email: string; role: string; personId?: string }[], more = false) => {
    const form = new FormData();
    form.set("invites", JSON.stringify(rows));
    if (more) form.set("more", "1");
    return inviteWorkspaceMembersAction({ success: false }, form);
  };
  const invitationTo = async (email: string) => {
    const [row] = await db.select().from(invitation).where(eq(invitation.email, email));
    return row!;
  };
  /** Sign in with this address and follow the link in the invitation. */
  const accept = (name: string, invitationId: string) => {
    mocks.getSession.mockResolvedValue({
      user: { id: userOf(name), email: address(name), name, emailVerified: true },
      session: { token: `token-${name}-${tag}` },
    });
    return acceptWorkspaceInvitationAction(invitationId);
  };

  beforeAll(async () => {
    fx = await createPipelineFixture();
    const permissions: Permission[] = ["jobs:view", "org_chart:view"];
    await db.insert(customRoles).values([
      {
        workspaceId: fx.workspaceId,
        key: roles.manager,
        name: "Store manager",
        permissions,
        scope: { jobAccess: "unit", departments: [], regions: [] },
        jobTitles: ["store manager"],
      },
      {
        workspaceId: fx.workspaceId,
        key: roles.regional,
        name: "Regional manager",
        permissions,
        scope: { jobAccess: "unit", departments: [], regions: [] },
        jobTitles: ["Regional*"],
      },
      {
        // Invites and edits members, but sees only their own part of the chart.
        workspaceId: fx.workspaceId,
        key: roles.desk,
        name: "People desk",
        permissions: [...permissions, "members:read", "members:invite", "members:edit"],
        scope: { jobAccess: "unit", departments: [], regions: [] },
        jobTitles: [],
      },
    ]);
    await addAccount("ada", "admin");
    await addAccount("bo", "admin");
    await addAccount("lee", roles.desk);
    as("ada", "admin");
    await load(without());
    for (const row of await db
      .select({ id: orgPeople.id, externalId: orgPeople.externalId })
      .from(orgPeople)
      .where(eq(orgPeople.workspaceId, fx.workspaceId))) {
      people[row.externalId] = row.id;
    }
  });

  beforeEach(async () => {
    mocks.sendWorkspaceEmail.mockReset().mockResolvedValue(true);
    as("ada", "admin");
    await db.delete(invitation).where(eq(invitation.organizationId, fx.workspaceId));
    await db
      .update(orgPeople)
      .set({ memberId: null, active: true })
      .where(eq(orgPeople.workspaceId, fx.workspaceId));
  });

  afterAll(async () => {
    if (!fx) return;
    await db.delete(orgImports).where(eq(orgImports.workspaceId, fx.workspaceId));
    await db.delete(orgPeople).where(eq(orgPeople.workspaceId, fx.workspaceId));
    await db.delete(orgUnits).where(eq(orgUnits.workspaceId, fx.workspaceId));
    await fx.cleanup();
    await db.delete(user).where(like(user.id, `%-${tag}`));
  });

  describe("who there is to invite", () => {
    it("suggests the role of the job title, and leaves out who has an account or an invitation", async () => {
      expect(await getInviteChartAction()).toEqual({
        waiting: [
          { role: roles.manager, people: 2 },
          { role: roles.regional, people: 1 },
        ],
      });
      await link("0012", "bo");
      expect((await invite([{ email: address("rita"), role: roles.regional, personId: people["20"] }])).sent).toBe(1);
      expect(await getInviteChartAction()).toEqual({ waiting: [{ role: roles.manager, people: 1 }] });

      const found = await searchInviteesAction("example");
      expect(found.map(({ employeeNumber, role, taken }) => [employeeNumber, role, taken])).toEqual([
        ["22", null, null],
        ["0012", roles.manager, "member"],
        ["13", roles.manager, null],
        ["21", null, null],
        ["20", roles.regional, "invited"],
        ["14", null, null],
      ]);
      expect((await listWaitingInviteesAction(roles.manager)).map((person) => person.name)).toEqual([
        "Milo Example",
      ]);
      expect(await listWaitingInviteesAction(roles.regional)).toEqual([]);
    });

    it("tells where each person sits, and their address when the chart has it", async () => {
      expect(await searchInviteesAction("olga")).toEqual([
        {
          id: people["21"],
          employeeNumber: "21",
          name: "Olga Example",
          jobTitle: "HR Partner",
          place: ["Head office"],
          email: "olga@example.test",
          role: null,
          taken: null,
        },
      ]);
      expect((await searchInviteesAction("13"))[0]?.place).toEqual(["Store 2", "Sales"]);
    });

    it("knows an employee number however the spreadsheet wrote it", async () => {
      const found = await findInviteesAction(["12", " 0012 ", "0013", "99", ""]);
      expect([...found].map(([number, person]) => [number, person.name])).toEqual([
        ["12", "MARA EXAMPLE"],
        [" 0012 ", "MARA EXAMPLE"],
        ["0013", "Milo Example"],
      ]);
    });

    it("is only for someone who reads the whole chart", async () => {
      as("lee", roles.desk);
      expect(await getInviteChartAction()).toBeNull();
      expect(await searchInviteesAction("example")).toEqual([]);
      expect((await findInviteesAction(["12"])).size).toBe(0);
      expect(await listWaitingInviteesAction(roles.manager)).toEqual([]);
      expect((await listInvitedNames()).size).toBe(0);
      const refused = await invite([
        { email: address("mara"), role: roles.manager, personId: people["0012"] },
      ]);
      expect(refused).toMatchObject({ success: true, sent: 0, skipped: [{ email: address("mara") }] });
    });
  });

  describe("inviting them", () => {
    it("says who they are and the role in the email, and links the account when they accept", async () => {
      const result = await invite([
        { email: address("mara"), role: roles.manager, personId: people["0012"] },
      ]);
      expect(result).toMatchObject({ success: true, sent: 1, skipped: [], emailFailed: [] });
      const [, email] = mocks.sendWorkspaceEmail.mock.calls[0]!;
      expect(email.react.props).toMatchObject({ inviteeName: "Mara", roleName: "Store manager" });
      const sent = await invitationTo(address("mara"));
      expect(await listInvitedNames()).toEqual(new Map([[sent.id, "MARA EXAMPLE"]]));
      expect(await getInvitationById(sent.id)).toMatchObject({
        personName: "MARA EXAMPLE",
        existingAuthUserId: null,
      });

      await addUser("mara");
      expect(await accept("mara", sent.id)).toEqual({
        success: true,
        organizationId: fx.workspaceId,
      });
      const [created] = await db
        .select({ id: member.id, role: member.role })
        .from(member)
        .where(eq(member.userId, userOf("mara")));
      expect(created!.role).toBe(roles.manager);
      expect(await memberOfPerson("0012")).toBe(created!.id);
      const [entry] = await db
        .select({ metadata: auditLogs.metadata })
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.workspaceId, fx.workspaceId),
            eq(auditLogs.action, "org_chart.person_member_changed"),
            eq(auditLogs.resourceId, people["0012"]!),
          ),
        );
      expect(entry!.metadata).toMatchObject({ memberId: created!.id, via: "invitation" });
      // The next invitation to the same person has nobody left to invite.
      const again = await invite([
        { email: address("other"), role: roles.manager, personId: people["0012"] },
      ]);
      expect(again.skipped).toEqual([
        { email: address("other"), reason: "This person already has an account." },
      ]);
    });

    it("refuses an invitation someone left the company with", async () => {
      await invite([{ email: address("milo"), role: roles.manager, personId: people["13"] }]);
      const sent = await invitationTo(address("milo"));
      await addUser("milo");
      await load(without("13"));
      expect(await accept("milo", sent.id)).toEqual({
        success: false,
        error: "This invitation is no longer valid. Contact whoever sent it.",
      });
      mocks.sendWorkspaceEmail.mockClear();
      expect(await resendWorkspaceInvitationAction(sent.id)).toEqual({
        success: false,
        error: "This person is not on the org chart.",
      });
      expect(await resendWorkspaceInvitationsAction([sent.id])).toEqual({
        success: true,
        sent: 0,
        failed: 1,
      });
      expect(mocks.sendWorkspaceEmail).not.toHaveBeenCalled();
      const gone = await invite([{ email: address("other"), role: roles.manager, personId: people["13"] }]);
      expect(gone.skipped).toEqual([
        { email: address("other"), reason: "This person is not on the org chart." },
      ]);
      await load(without());
      expect(await accept("milo", sent.id)).toMatchObject({ success: true });
    });

    it("gives one person one invitation, whatever the address", async () => {
      const result = await invite([
        { email: address("sam"), role: "recruiter", personId: people["14"] },
        { email: address("sam2"), role: "recruiter", personId: people["14"] },
      ]);
      expect(result).toMatchObject({
        sent: 1,
        skipped: [{ email: address("sam2"), reason: "This person already has a pending invitation." }],
      });
    });

    it("links at once an address that has an account already", async () => {
      // An account outside the workspace joins it; one inside only gets linked.
      await addUser("rita");
      const result = await invite([
        { email: address("rita"), role: roles.regional, personId: people["20"] },
        { email: address("bo"), role: roles.manager, personId: people["22"] },
      ]);
      // An administrator is not below another, so linking them is not for `ada` to do.
      expect(result).toMatchObject({ added: 1, linked: 0, skipped: [{ email: address("bo") }] });
      expect(await memberOfPerson("20")).not.toBeNull();
      expect(await memberOfPerson("22")).toBeNull();

      const desk = await invite([
        { email: address("lee"), role: roles.manager, personId: people["21"] },
      ]);
      expect(desk).toMatchObject({ sent: 0, added: 0, linked: 1, skipped: [] });
      expect(await memberOfPerson("21")).toBe(memberOf("lee"));
      const [row] = await db.select({ role: member.role }).from(member).where(eq(member.id, memberOf("lee")));
      expect(row!.role).toBe(roles.desk);
      const other = await invite([
        { email: address("lee"), role: roles.manager, personId: people["14"] },
      ]);
      expect(other.skipped).toEqual([
        {
          email: address("lee"),
          reason: "This account already belongs to someone else on the org chart.",
        },
      ]);
    });

    it("lets someone hired again, with a new employee number, back into their account", async () => {
      await addAccount("rae", roles.manager);
      await link("13", "rae");
      const rehired = { ...PEOPLE[1]!, id: "77" };
      await load(chartOf([...PEOPLE.filter((person) => person.id !== "13"), rehired]), "?access=1");
      expect((await accountOf("rae")).status).toBe("suspended");
      const [again] = await searchInviteesAction("77");
      expect(again).toMatchObject({ name: "Milo Example", taken: null });

      const rows = [{ email: address("rae"), role: roles.manager, personId: again!.id }];
      expect((await invite(rows)).skipped).toEqual([
        {
          email: address("rae"),
          reason:
            "This account is not active. To let them in again, open its access profile in the members list.",
        },
      ]);
      await updateMemberAccessAction({ memberId: memberOf("rae"), status: "active" });
      const offered = async () => (await listOrgLinkableMembers()).map((account) => account.id);
      expect(await offered()).toContain(memberOf("rae"));
      expect(await invite(rows)).toMatchObject({ linked: 1, skipped: [] });
      expect(await offered()).not.toContain(memberOf("rae"));
      expect(await memberOfPerson("13")).toBeNull();
      expect((await searchInviteesAction("77"))[0]?.taken).toBe("member");
      await load(without());
      await db.delete(member).where(eq(member.id, memberOf("rae")));
    });

    it("remembers which emails did not leave, until one does", async () => {
      mocks.sendWorkspaceEmail.mockResolvedValue(false);
      const result = await invite([{ email: address("late"), role: "recruiter" }]);
      expect(result).toMatchObject({ sent: 1, emailFailed: [address("late")] });
      const failed = await invitationTo(address("late"));
      expect(failed.emailFailedAt).not.toBeNull();
      expect(await resendWorkspaceInvitationsAction([failed.id])).toEqual({
        success: true,
        sent: 0,
        failed: 1,
      });
      mocks.sendWorkspaceEmail.mockResolvedValue(true);
      expect(await resendWorkspaceInvitationsAction([failed.id])).toEqual({
        success: true,
        sent: 1,
        failed: 0,
      });
      expect((await invitationTo(address("late"))).emailFailedAt).toBeNull();
    });
  });

  describe("when the chart is loaded again", () => {
    const signIn = async (name: string) => {
      await db.insert(session).values({
        id: `session-${name}-${tag}`,
        token: `load-${name}-${tag}`,
        userId: userOf(name),
        expiresAt: new Date(Date.now() + 3_600_000),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    };
    const isSignedIn = async (name: string) =>
      (await db.select({ id: session.id }).from(session).where(eq(session.userId, userOf(name)))).length > 0;
    const activate = (...names: string[]) =>
      db
        .update(member)
        .set({ status: "active", leftOrgChartAt: null })
        .where(inArray(member.id, names.map(memberOf)));

    beforeAll(async () => {
      await addAccount("gil", roles.manager);
      await addAccount("hal", roles.manager);
    });
    beforeEach(async () => {
      await db.delete(session).where(like(session.id, `session-%-${tag}`));
      await activate("ada", "bo", "gil", "hal");
      await link("0012", "gil");
      await link("13", "hal");
    });

    it("shows whose access changes before it changes, and suspends only when told to", async () => {
      await signIn("gil");
      await invite([{ email: address("late"), role: "recruiter", personId: people["14"] }]);
      const chart = without("0012", "14");
      expect(await review(chart)).toEqual({
        leaving: [{ name: "MARA EXAMPLE", jobTitle: "Store Manager" }],
        returning: [],
        locked: [],
        invitations: [{ name: "Sam Example", jobTitle: "Sales Consultant" }],
        incomplete: false,
      });
      expect(await accountOf("gil")).toEqual({ status: "active", left: false });
      expect(await isSignedIn("gil")).toBe(true);

      const summary = await load(chart, "?access=1");
      expect(summary.access).toEqual({ suspended: 1, restored: 0, invitationsCanceled: 1 });
      expect(await accountOf("gil")).toEqual({ status: "suspended", left: true });
      expect(await isSignedIn("gil")).toBe(false);
      expect(await accountOf("hal")).toEqual({ status: "active", left: false });
      expect((await invitationTo(address("late"))).status).toBe("canceled");
      const logged = await db
        .select({ action: auditLogs.action, resourceId: auditLogs.resourceId, metadata: auditLogs.metadata })
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.workspaceId, fx.workspaceId),
            inArray(auditLogs.action, ["member.access_profile_changed", "member.invitation_canceled"]),
          ),
        );
      expect(logged).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            resourceId: memberOf("gil"),
            metadata: { status: "suspended", via: "org_chart_import" },
          }),
          expect.objectContaining({
            action: "member.invitation_canceled",
            metadata: expect.objectContaining({ via: "org_chart_import" }),
          }),
        ]),
      );

      // Back in a later file, back in the product.
      expect((await review(without())).returning).toEqual([
        { name: "MARA EXAMPLE", jobTitle: "Store Manager" },
      ]);
      expect((await load(without(), "?access=1")).access).toEqual({
        suspended: 0,
        restored: 1,
        invitationsCanceled: 0,
      });
      expect(await accountOf("gil")).toEqual({ status: "active", left: false });
    });

    it("leaves accounts alone when told to, and does not bring it up again", async () => {
      expect((await load(without("0012"))).access).toBeUndefined();
      expect(await accountOf("gil")).toEqual({ status: "active", left: false });
      expect((await review(without("0012"))).leaving).toEqual([]);
      await load(without());
    });

    it("never undoes what someone decided by hand, or what the directory says", async () => {
      const decide = (status: "active" | "suspended") =>
        updateMemberAccessAction({ memberId: memberOf("gil"), status });
      expect(await decide("suspended")).toEqual({ success: true });
      await load(without("0012"), "?access=1");
      expect((await load(without(), "?access=1")).access?.restored).toBe(0);
      expect(await accountOf("gil")).toEqual({ status: "suspended", left: false });

      // Suspended by a load, opened by hand and then suspended by hand: it is theirs now.
      await activate("gil");
      await load(without("0012"), "?access=1");
      expect(await updateMemberAccessAction({ memberId: memberOf("gil"), region: "South", status: "suspended" })).toEqual({ success: true });
      expect(await accountOf("gil")).toEqual({ status: "suspended", left: true });
      await decide("active");
      await decide("suspended");
      expect((await review(without())).returning).toEqual([]);

      await activate("gil");
      await load(without(), "?access=1");
      await load(without("0012"), "?access=1");
      await deactivateScimUser(fx.workspaceId, memberOf("gil"), "http://localhost");
      expect(await accountOf("gil")).toEqual({ status: "inactive", left: false });
      expect((await load(without(), "?access=1")).access?.restored).toBe(0);
    });

    it("does not touch whoever loads it, or anyone whose role is not below theirs", async () => {
      await link("22", "ada");
      await link("20", "bo");
      const chart = without("22", "20", "0012");
      expect(await review(chart)).toMatchObject({
        leaving: [{ name: "MARA EXAMPLE" }],
        locked: [{ name: "Ada Example" }, { name: "Rita Example" }],
      });
      expect((await load(chart, "?access=1")).access?.suspended).toBe(1);
      expect(await accountOf("ada")).toEqual({ status: "active", left: false });
      expect(await accountOf("bo")).toEqual({ status: "active", left: false });
      await load(without(), "?access=1");
    });

    it("warns about a file that may hold only part of the company", async () => {
      const crowd = Array.from({ length: 30 }, (_, index) => ({
        id: `9${String(index).padStart(3, "0")}`,
        name: `Person ${index} Example`,
        unitId: "1.s1",
      }));
      await load(chartOf([...PEOPLE, ...crowd]));
      expect((await review(without())).incomplete).toBe(true);
      expect((await review(chartOf([...PEOPLE, ...crowd.slice(0, 25)]))).incomplete).toBe(false);
      await load(without());
    });

    it("is refused to someone who sees only part of the chart", async () => {
      as("lee", roles.desk);
      expect(await post(without("0012"), "?check=1")).toMatchObject({
        status: 403,
        body: { error: { code: "forbidden" } },
      });
    });
  });
});
