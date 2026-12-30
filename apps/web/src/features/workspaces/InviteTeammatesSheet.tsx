"use client";

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  PlusIcon,
  Trash2Icon,
  Upload,
  UserPlusIcon,
} from "lucide-react";
import { toast } from "@/lib/notification-island/toast";

import {
  cancelWorkspaceInvitationAction,
  inviteWorkspaceMembersAction,
} from "@/features/workspaces/actions";
import { BatchProgress, useBatchRun } from "@/features/workspaces/BatchProgress";
import type { WorkspaceInvitationItem } from "@/features/workspaces/data";
import { INVITE_EMAIL_RE, invitesFromCsv } from "@/features/workspaces/invite-csv";
import { InviteFromChart, describeInvitee } from "@/features/workspaces/InviteFromChart";
import {
  inviteProblems,
  inviteRow,
  isBlankRow,
  rowsFromFile,
  withRows,
  type InviteProblem,
  type InviteRow,
} from "@/features/workspaces/invite-rows";
import { roleLabel } from "@/features/workspaces/permissions";
import { ShowMore, useShown } from "@/features/workspaces/ShowMore";
import { findInviteesAction, getInviteChartAction } from "@/features/org-chart/invitee-actions";
import {
  INVITEE_LOOKUP_LIMIT,
  type InviteChart,
  type Invitee,
} from "@/features/org-chart/invitees-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { EmailText } from "@/components/ui/email-text";
import { cn } from "@/lib/utils";

export type AssignableRole = { key: string; name: string };

export type InviteLinkState = {
  token: string | null;
  role: string;
  enabled: boolean;
};

const roleFieldId = (row: InviteRow) => `${row.id}-role`;

/** What a send did, added up over its parts. */
type Tally = {
  sent: number;
  added: number;
  linked: number;
  emailFailed: number;
  refusals: string[];
  /** Why it stopped short, when a whole part was turned down. */
  error: string | null;
};

/**
 * Shared invite drawer used by both the sidebar "Invite team" button and the
 * Members settings page. Multi-row (per-row role), people from the org chart,
 * paste-emails, spreadsheet import, and pending invitations. The shareable link
 * lives separately in {@link InviteLinkButton}.
 */
export function InviteTeammatesSheet({
  assignableRoles,
  pendingInvitations,
  open,
  onOpenChange,
  trigger,
  refreshOnSuccess,
}: {
  assignableRoles: AssignableRole[];
  pendingInvitations?: WorkspaceInvitationItem[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Custom trigger. Omit when driving the sheet via open/onOpenChange. */
  trigger?: ReactNode;
  /** Keep the current flow in place after a successful invite batch. */
  refreshOnSuccess?: boolean;
}) {
  // Sacred rule: nobody is invited straight to Owner. Promotion happens
  // deliberately from the members list, never a fat-finger in a dropdown.
  const invitableRoles = useMemo(
    () => assignableRoles.filter((r) => r.key !== "owner"),
    [assignableRoles],
  );
  const roleName = useCallback(
    (key: string) => assignableRoles.find((r) => r.key === key)?.name ?? roleLabel(key),
    [assignableRoles],
  );
  const shouldRefresh = refreshOnSuccess ?? true;
  const t = useTranslations("features.workspaces.inviteTeammatesSheet");
  const router = useRouter();

  const [openHere, setOpenHere] = useState(false);
  const isOpen = open ?? openHere;
  const [rows, setRows] = useState<InviteRow[]>(() => [inviteRow()]);
  const [pasteRole, setPasteRole] = useState("");
  // Set by a send that left someone without a role, to point at the rows at fault.
  const [roleMissing, setRoleMissing] = useState(false);
  // Null while it loads, and for good without an org chart to invite from.
  const [chart, setChart] = useState<InviteChart | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const batch = useBatchRun();
  const sending = batch.progress !== null;

  const problems = useMemo(() => inviteProblems(rows), [rows]);
  const listedIds = useMemo(
    () => new Set(rows.flatMap((row) => row.person?.id ?? [])),
    [rows],
  );
  const { shown, hidden, showMore, showUpTo } = useShown(rows);
  const onScreen = shown.length;
  const readyRows = rows.filter((row) => !isBlankRow(row) && !problems.has(row.id));

  const loadChart = useCallback(() => {
    void getInviteChartAction()
      .then(setChart)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (isOpen) loadChart();
  }, [isOpen, loadChart]);

  function changeOpen(next: boolean) {
    // Closing would hide a send that goes on.
    if (sending && !next) return;
    setOpenHere(next);
    onOpenChange?.(next);
  }

  // What the rows call stays the same while someone types, so that on a long
  // list only the row being edited is drawn again.
  const updateRow = useCallback((id: string, patch: Partial<InviteRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, refusal: null, ...patch } : r)),
    );
  }, []);

  const removeRow = useCallback((id: string) => {
    setRows((prev) => (prev.length === 1 ? [inviteRow()] : prev.filter((r) => r.id !== id)));
  }, []);

  /** Adds rows below the ones on screen, for them to be seen. */
  const insertRows = useCallback(
    (count: number, insert: (prev: InviteRow[], at: number) => InviteRow[]) => {
      setRows((prev) => insert(prev, onScreen));
      showUpTo(onScreen + count);
    },
    [onScreen, showUpTo],
  );

  // The next person usually gets the role just picked for the one above.
  function addRow() {
    insertRows(1, (prev, at) => [
      ...prev.slice(0, at),
      inviteRow({ role: prev[at - 1]?.role }),
      ...prev.slice(at),
    ]);
  }

  // The role of the pasted list, also for the people already listed without one.
  function choosePasteRole(role: string) {
    setPasteRole(role);
    setRows((prev) => prev.map((r) => (r.role || isBlankRow(r) ? r : { ...r, role })));
  }

  /** People picked off the chart, with the role their job title suggests. */
  function addPeople(people: Invitee[]) {
    const invitable = new Set(invitableRoles.map((role) => role.key));
    insertRows(people.length, (prev, at) => {
      const listed = new Set(prev.flatMap((row) => row.person?.id ?? []));
      return withRows(
        prev,
        people
          .filter((person) => !listed.has(person.id))
          .map((person) =>
            inviteRow({
              person,
              email: person.email ?? "",
              role: person.role && invitable.has(person.role) ? person.role : "",
            }),
          ),
        at,
      );
    });
  }

  // Append emails parsed from a blob of pasted text (commas, spaces, newlines).
  const handlePaste = useCallback(
    (text: string) => {
      const emails = text.split(/[\s,;]+/).filter((t) => INVITE_EMAIL_RE.test(t));
      if (!emails.length) {
        toast.error(t("noValidPasteEmails"));
        return;
      }
      insertRows(emails.length, (prev, at) => {
        const seen = new Set(prev.map((row) => row.email.trim().toLowerCase()));
        const fresh: InviteRow[] = [];
        for (const raw of emails) {
          const email = raw.toLowerCase();
          if (seen.has(email)) continue;
          seen.add(email);
          fresh.push(inviteRow({ email, role: pasteRole }));
        }
        return withRows(prev, fresh, at);
      });
      toast.success(t("pastedEmailsAdded", { count: emails.length }));
    },
    [insertRows, pasteRole, t],
  );

  async function importFile(file: File) {
    setImporting(true);
    try {
      // Loaded only here: this sheet comes along with every page of the dashboard.
      const { readSpreadsheet } = await import("@/lib/spreadsheet-file");
      const cells = await readSpreadsheet(file).catch(() => null);
      if (!cells) {
        toast.error(t("fileUnreadable"));
        return;
      }
      if (!cells.length) {
        toast.error(t("fileEmpty"));
        return;
      }
      const inFile = invitesFromCsv(cells, invitableRoles, {
        email: t("columns.email"),
        role: t("columns.role"),
        employeeNumber: t("columns.employeeNumber"),
      });
      if (inFile.length > INVITEE_LOOKUP_LIMIT) {
        toast.error(t("fileTooLong", { count: INVITEE_LOOKUP_LIMIT }));
        return;
      }
      const numbers = inFile.flatMap((row) => row.employeeNumber ?? []);
      const hasChart = numbers.length > 0 && (chart ?? (await getInviteChartAction())) !== null;
      const added = rowsFromFile(inFile, {
        listed: rows,
        people: hasChart ? await findInviteesAction(numbers) : null,
        roles: new Set(invitableRoles.map((role) => role.key)),
        defaultRole: pasteRole,
      });
      const leftOut = [
        added.taken ? t("fileTaken", { count: added.taken }) : null,
        added.noEmail ? t("fileNoEmail", { count: added.noEmail }) : null,
      ]
        .filter((line) => line !== null)
        .join(" ");
      if (!added.rows.length) {
        toast.error(t("fileNobody"), { description: leftOut || undefined, duration: 10_000 });
        return;
      }
      insertRows(added.rows.length, (prev, at) => withRows(prev, added.rows, at));
      const summary = t("fileImported", { count: added.rows.length });
      if (leftOut) toast.warning(summary, { description: leftOut, duration: 10_000 });
      else toast.success(summary);
    } catch {
      toast.error(t("importFailed"));
    } finally {
      setImporting(false);
    }
  }

  function announce({ sent, added, linked, emailFailed, refusals, error }: Tally) {
    const description =
      [
        error,
        refusals.length
          ? t("skipped", { count: refusals.length, reason: refusals[0]! })
          : null,
        linked ? t("linked", { count: linked }) : null,
        emailFailed ? t("emailNotSent", { count: emailFailed }) : null,
      ]
        .filter((line) => line !== null)
        .join(" ") || undefined;
    if (sent + added + linked === 0) {
      // Nothing went out: this is a failure, not a "Done".
      toast.error(t("noneSent"), { description, duration: 10_000 });
      return;
    }
    const summary =
      sent && added
        ? t("invitedAndAdded", { sent, added })
        : sent
          ? t("invited", { count: sent })
          : added
            ? t("added", { count: added })
            : t("done");
    if (error || refusals.length || emailFailed) {
      toast.warning(summary, { description, duration: 10_000 });
    } else {
      toast.success(summary, { description });
    }
  }

  // Whoever went through leaves the list; the ones turned down stay, with the
  // reason, to be fixed and sent again.
  async function send() {
    if (!readyRows.length) {
      toast.error(t("addValidEmail"));
      return;
    }
    const roleless = readyRows.find((r) => !r.role);
    if (roleless) {
      setRoleMissing(true);
      toast.error(t("roleMissing"));
      // On a long list the first one is easily out of sight.
      showUpTo(rows.indexOf(roleless) + 1, Infinity);
      requestAnimationFrame(() => document.getElementById(roleFieldId(roleless))?.focus());
      return;
    }
    setRoleMissing(false);
    const tally: Tally = {
      sent: 0,
      added: 0,
      linked: 0,
      emailFailed: 0,
      refusals: [],
      error: null,
    };
    await batch.run(readyRows, async (part, last) => {
      const form = new FormData();
      form.set(
        "invites",
        JSON.stringify(
          part.map(({ email, role, person }) => ({
            email: email.trim(),
            role,
            ...(person ? { personId: person.id } : {}),
          })),
        ),
      );
      if (!last) form.set("more", "1");
      const result = await inviteWorkspaceMembersAction({ success: false }, form).catch(() => null);
      if (!result?.success) {
        tally.error = result?.error ?? t("sendFailed");
        return false;
      }
      const skipped = new Map(result.skipped?.map(({ email, reason }) => [email, reason]));
      tally.sent += result.sent ?? 0;
      tally.added += result.added ?? 0;
      tally.linked += result.linked ?? 0;
      tally.emailFailed += result.emailFailed?.length ?? 0;
      tally.refusals.push(...skipped.values());
      const inPart = new Set(part.map((row) => row.id));
      setRows((prev) => {
        const kept = prev.flatMap((row) => {
          if (!inPart.has(row.id)) return [row];
          const refusal = skipped.get(row.email.trim().toLowerCase());
          return refusal ? [{ ...row, refusal }] : [];
        });
        return kept.length ? kept : [inviteRow()];
      });
      return true;
    });
    announce(tally);
    loadChart();
    if (shouldRefresh) router.refresh();
  }

  return (
    <Sheet open={isOpen} onOpenChange={changeOpen} mobilePresentation="bottom-on-mobile">
      {trigger ? <SheetTrigger asChild>{trigger}</SheetTrigger> : null}
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b px-5 py-4 text-left">
          <SheetTitle className="font-display text-lg font-semibold tracking-tight">
            {t("title")}
          </SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">
            {t("description")}
          </SheetDescription>
        </SheetHeader>

        <div className="relative flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {chart ? (
            <InviteFromChart
              chart={chart}
              roleName={roleName}
              listedIds={listedIds}
              disabled={sending}
              onAdd={addPeople}
            />
          ) : null}

          {/* Per-row email + role */}
          <div className="space-y-4 sm:space-y-2">
            {problems.size > 0 && rows.length > 1 ? (
              <p className="text-small text-warning-clay" role="status">
                {t("attention", { count: problems.size })}
              </p>
            ) : null}
            {shown.map((row) => (
              <InviteRowFields
                key={row.id}
                row={row}
                problem={problems.get(row.id) ?? null}
                roles={invitableRoles}
                roleMissing={roleMissing}
                disabled={sending}
                onChange={updateRow}
                onRemove={removeRow}
                onPasteList={handlePaste}
              />
            ))}
            <ShowMore hidden={hidden} onClick={showMore} />
            <div className="flex items-center gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={addRow}
                disabled={sending}
                className="text-muted-foreground"
              >
                <PlusIcon className="size-4" />
                {t("addAnother")}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.xlsx,text/csv"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void importFile(file);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={sending || importing}
                onClick={() => fileRef.current?.click()}
                className="text-muted-foreground"
              >
                <Upload className="size-4" />
                {importing ? t("importing") : t("importFile")}
              </Button>
            </div>
          </div>

          {/* Paste a list */}
          <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t("pasteList")}
              </Label>
              <Select value={pasteRole} onValueChange={choosePasteRole} disabled={sending}>
                <SelectTrigger className="h-8 w-52" aria-label={t("pasteRole")}>
                  <SelectValue placeholder={t("chooseRole")} />
                </SelectTrigger>
                <SelectContent>
                  {invitableRoles.map((r) => (
                    <SelectItem key={r.key} value={r.key}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Textarea
              placeholder={t("pasteListPlaceholder")}
              rows={2}
              disabled={sending}
              className="resize-none bg-background text-sm"
              onChange={(e) => {
                const v = e.target.value;
                if (v.includes("\n")) {
                  handlePaste(v);
                  e.target.value = "";
                }
              }}
              onBlur={(e) => {
                if (e.target.value.trim()) {
                  handlePaste(e.target.value);
                  e.target.value = "";
                }
              }}
            />
            <p className="text-[11px] text-muted-foreground">
              {t("pasteHelp")}
            </p>
          </div>

          {pendingInvitations ? (
            <PendingList invitations={pendingInvitations} roleName={roleName} />
          ) : null}
        </div>

        <div className="border-t px-5 py-4">
          {batch.progress ? (
            <BatchProgress
              progress={batch.progress}
              stopping={batch.stopping}
              onStop={batch.stop}
            />
          ) : (
            <Button
              type="button"
              onClick={() => void send()}
              disabled={importing || !readyRows.length}
              className="w-full"
            >
              <UserPlusIcon className="size-4" />
              {t("sendInvites", { count: readyRows.length })}
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** One person being invited: who they are, when the org chart says so, their address and their role. */
const InviteRowFields = memo(function InviteRowFields({
  row,
  problem,
  roles,
  roleMissing,
  disabled,
  onChange,
  onRemove,
  onPasteList,
}: {
  row: InviteRow;
  problem: InviteProblem | null;
  roles: AssignableRole[];
  /** A send was refused for the people without a role. */
  roleMissing: boolean;
  disabled: boolean;
  onChange: (id: string, patch: Partial<InviteRow>) => void;
  onRemove: (id: string) => void;
  onPasteList: (text: string) => void;
}) {
  const t = useTranslations("features.workspaces.inviteTeammatesSheet");
  const { person, email, role, unknownNumber, refusal } = row;
  // A typed address says what is wrong with it by its border alone while it is
  // being typed. Whoever comes from a file or the chart gets it in words.
  const note =
    refusal ??
    (problem === null || (problem === "emailInvalid" && !person)
      ? null
      : t(`problems.${problem}`, { number: unknownNumber ?? "" }));
  const noteId = `${row.id}-note`;
  const invalid = problem === "emailInvalid" || problem === "emailRepeated";
  const whose = person?.name ?? email;
  return (
    <div className="space-y-1">
      {person ? (
        <p className="pt-1 text-caption text-soft-ink [overflow-wrap:anywhere]">
          <span className="text-small font-medium text-near-ink">{person.name}</span>{" "}
          {describeInvitee(person)}
        </p>
      ) : null}
      {/* On a phone the address takes the whole line, and the role goes below it. */}
      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <Input
          type="email"
          value={email}
          onChange={(e) => onChange(row.id, { email: e.target.value })}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (!person && /[\s,;]/.test(text.trim())) {
              e.preventDefault();
              onPasteList(text);
            }
          }}
          placeholder={t("emailPlaceholder")}
          aria-label={person ? t("emailFor", { name: person.name }) : t("columns.email")}
          aria-invalid={invalid}
          aria-describedby={note ? noteId : undefined}
          className={cn("basis-full sm:flex-1", invalid && "border-destructive")}
          disabled={disabled}
        />
        <Select
          value={role}
          onValueChange={(next) => onChange(row.id, { role: next })}
          disabled={disabled}
        >
          <SelectTrigger
            id={roleFieldId(row)}
            className="min-w-0 flex-1 sm:w-52 sm:flex-none"
            aria-label={whose ? t("roleFor", { email: whose }) : t("role")}
            aria-invalid={(roleMissing && !role && !isBlankRow(row)) || undefined}
          >
            <SelectValue placeholder={t("chooseRole")} />
          </SelectTrigger>
          <SelectContent>
            {roles.map((r) => (
              <SelectItem key={r.key} value={r.key}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          className="shrink-0 text-muted-foreground hover:text-destructive"
          onClick={() => onRemove(row.id)}
          aria-label={whose ? t("removeFor", { name: whose }) : t("removeRow")}
        >
          <Trash2Icon className="size-4" />
        </Button>
      </div>
      {note ? (
        <p id={noteId} className="text-caption text-warning-clay">
          {note}
        </p>
      ) : null}
    </div>
  );
});

/** Who was invited already and has not answered. */
const PendingList = memo(function PendingList({
  invitations,
  roleName,
}: {
  invitations: WorkspaceInvitationItem[];
  roleName: (key: string) => string;
}) {
  const t = useTranslations("features.workspaces.inviteTeammatesSheet");
  const pending = invitations.filter((i) => i.status === "pending");
  const { shown, hidden, showMore } = useShown(pending);
  if (pending.length === 0) return null;
  return (
    <div className="space-y-2">
      <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {t("pending", { count: pending.length })}
      </Label>
      <ul className="divide-y rounded-lg border">
        {shown.map((inv) => (
          <li
            key={inv.id}
            className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
          >
            <div className="min-w-0">
              <p className="font-medium break-words"><EmailText value={inv.email} /></p>
              <p className="text-xs text-muted-foreground">
                {[inv.personName, roleName(inv.role)].filter(Boolean).join(" · ")}
              </p>
            </div>
            <CancelInvite invitationId={inv.id} />
          </li>
        ))}
      </ul>
      <ShowMore hidden={hidden} onClick={showMore} />
    </div>
  );
});

function CancelInvite({ invitationId }: { invitationId: string }) {
  const t = useTranslations("features.workspaces.inviteTeammatesSheet");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={isPending}
      className="shrink-0 text-xs text-muted-foreground hover:text-destructive"
      onClick={() => {
        startTransition(async () => {
          const result = await cancelWorkspaceInvitationAction(invitationId);
          if (result.success) {
            toast.success(t("invitationCanceled"));
            router.refresh();
          } else {
            toast.error(result.error ?? t("cancelFailed"));
          }
        });
      }}
    >
      {isPending ? t("canceling") : t("cancel")}
    </Button>
  );
}
