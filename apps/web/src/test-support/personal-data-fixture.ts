import { randomUUID } from "node:crypto";

import { sql, type SQL } from "drizzle-orm";

import { db } from "@tryjobs/db";

/**
 * Writes one synthetic person into every place TryJobs can store candidate
 * data, with the same marker text in every free-text column, and finds what is
 * left of that marker anywhere in the database. The tests that erase a
 * candidate use it to prove nothing personal survives.
 *
 * It reads the live schema, so it covers what does not exist yet. A new table
 * that references a candidate gets a row, and a new text column gets the
 * marker, without touching this file. The test then fails until the code that
 * erases candidates handles them.
 */

type Column = {
  table: string;
  name: string;
  /** Full type, as in a cast: `text[]`, `application_status`, `uuid`. */
  type: string;
  required: boolean;
  /** Table this column points to, when it is a foreign key. */
  references: string | null;
  enumLabel: string | null;
  /** A text column with a default holds a status or a kind. */
  textWithDefault: boolean;
};

type Schema = Map<string, Column[]>;
type Values = Record<string, unknown>;

/**
 * Columns that hold a code the app chooses, never something about a person.
 * They keep a valid value instead of the marker. Add a column here only when
 * that is true of it: anything else must be cleared by the erasing code.
 */
const CODES: Record<string, unknown> = {
  "ai_action_receipts.request_hash": "hash",
  "ai_action_receipts.status": "completed",
  "ai_action_receipts.tool_name": "addCandidateNote",
  "applications.rejection_reason_code": "other",
  "applications.source": "career_site",
  "candidate_deletion_jobs.last_error": null,
  "candidate_deletion_jobs.blocked_reason": null,
  "candidate_deletion_jobs.locked_by": null,
  "candidate_deletion_jobs.requested_by": "system",
  "candidate_deletion_jobs.stats": null,
  "candidate_portal_challenges.type": "registration",
  "candidates.preferred_email_locale": "pt-BR",
  // The legal text the person was shown, not something they wrote.
  "consent_records.consent_text": "I agree to the privacy policy.",
  "document_associations.target_type": "candidate",
  "interviews.jitsi_room": null,
  "interviews.zoom_meeting_id": null,
  "mail_idempotency_keys.status": "sent",
  "mail_threads.source": "provider",
  "offer_approvals.terms_hash": "hash",
  "offers.approved_terms_hash": "hash",
  "offers.currency": "BRL",
  "offers.decision_source": "portal",
  "offers.decline_reason_code": "salary",
  "offers.letter_terms_hash": "hash",
  "scorecards.stage_name": "Interview",
  "signature_artifacts.kind": "signed_document",
  "signature_fields.type": "signature",
  "signature_fields.x": 0.1,
  "signature_fields.y": 0.1,
  "signature_fields.w": 0.2,
  "signature_fields.h": 0.1,
  "workflow_runs.cursor_node_id": null,
  "workflow_runs.locked_by": null,
  "workflow_runs.retry_node_id": null,
};

/**
 * What a finished import leaves on a row: the values of the file are cleared
 * when the import ends (see "Candidate imports" in the privacy guide).
 */
const FINISHED_IMPORT_ROW = {
  payload: null,
  issue: null,
  match_confidence: null,
  match_reasons: null,
  status: "created",
  error_code: null,
};

let loaded: Promise<Schema> | undefined;
const loadSchema = () => (loaded ??= readSchema());

async function readSchema(): Promise<Schema> {
  const rows = (await db.execute(sql`
    select c.relname as "table", a.attname as "name",
      format_type(a.atttypid, a.atttypmod) as "type",
      (a.attnotnull and not a.atthasdef and a.attidentity = '') as "required",
      (a.atthasdef and a.atttypid = 'text'::regtype) as "textWithDefault",
      (select e.enumlabel from pg_enum e where e.enumtypid = a.atttypid order by e.enumsortorder limit 1) as "enumLabel",
      (
        select parent.relname
        from pg_constraint k
        cross join lateral unnest(k.conkey, k.confkey) as pair(child, target)
        join pg_class parent on parent.oid = k.confrelid
        join pg_attribute pa on pa.attrelid = k.confrelid and pa.attnum = pair.target
        where k.contype = 'f' and k.conrelid = c.oid and pair.child = a.attnum
          and pa.attname not in ('workspace_id', 'job_id', 'candidate_id')
        order by array_length(k.conkey, 1)
        limit 1
      ) as "references"
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    order by c.relname, a.attnum
  `)) as unknown as Column[];
  const schema: Schema = new Map();
  for (const row of rows) schema.set(row.table, [...(schema.get(row.table) ?? []), row]);
  return schema;
}

/** Tables that reference a candidate, directly or through another table. */
function tablesOfCandidate(schema: Schema): string[] {
  const found = new Set(["candidates"]);
  for (let size = 0; size !== found.size; ) {
    size = found.size;
    for (const [table, columns] of schema) {
      if (columns.some((column) => column.references && found.has(column.references))) found.add(table);
    }
  }
  return [...found];
}

export type PersonFixture = {
  marker: string;
  candidateId: string;
  applicationId: string;
  /** Rows written for the person, by table. */
  id: (table: string) => string;
  /** Adds a row; columns left out are filled like every other. */
  add: (table: string, values?: Values) => Promise<string>;
};

/**
 * `ids` are rows of the workspace that are not about the person: its owner, an
 * open job and a stage.
 */
export async function createPerson(input: {
  workspaceId: string;
  userId: string;
  jobId: string;
  stageId: string;
  marker?: string;
}): Promise<PersonFixture> {
  const schema = await loadSchema();
  const marker = input.marker ?? `zz${randomUUID().slice(0, 8)}`;
  const personTables = new Set(tablesOfCandidate(schema));
  const rows = new Map<string, string>();
  const shared = new Map<string, string>([
    ["organization", input.workspaceId],
    ["user", input.userId],
    ["jobs", input.jobId],
    ["job_stages", input.stageId],
  ]);
  const pending = new Set<string>();

  async function insert(table: string, given: Values, about: "person" | "workspace"): Promise<string> {
    const columns = schema.get(table);
    if (!columns) throw new Error(`Unknown table ${table}`);
    const values: Values = {};
    for (const column of columns) {
      const { name, references, type, required } = column;
      if (name in given) {
        values[name] = given[name];
        continue;
      }
      if (name === "workspace_id") {
        values[name] = input.workspaceId;
        continue;
      }
      // The key of the automation step that wrote the row, unique per workspace.
      if (name === "workflow_effect_id") continue;
      const code = `${table}.${name}`;
      if (code in CODES) {
        values[name] = CODES[code];
        continue;
      }
      if (references) {
        // A pointer to the same table (merged into, replaces) stays empty.
        if (references === table && !required) continue;
        const known = await rowOf(references, required);
        if (known) values[name] = known;
        continue;
      }
      if (type === "text" && (required || about === "person") && !column.textWithDefault) {
        values[name] = about === "person" ? `${marker} ${name}` : `fixture ${randomUUID()}`;
      } else if (type === "text[]" && about === "person") {
        values[name] = `{${marker}}`;
      } else if (type === "jsonb" && (required || about === "person")) {
        values[name] = about === "person" ? { [`${name}Of`]: marker } : {};
      } else if (column.enumLabel && required) {
        values[name] = column.enumLabel;
      } else if (required && type === "uuid") {
        values[name] = randomUUID();
      } else if (required && type.startsWith("timestamp")) {
        values[name] = new Date(Date.now() + 86_400_000).toISOString();
      } else if (required && type === "boolean") {
        values[name] = false;
      } else if (required && type !== "text") {
        values[name] = 1;
      }
    }
    const entries = Object.entries(values);
    const typeOf = new Map(columns.map((column) => [column.name, column.type]));
    const cast = ([name, value]: [string, unknown]): SQL => {
      if (value === null || value === undefined) return sql`null`;
      const text = typeof value === "object" ? JSON.stringify(value) : String(value);
      return sql`(${text}::text)::${sql.raw(typeOf.get(name)!)}`;
    };
    const key = columns.some((column) => column.name === "id") ? "id" : columns[0]!.name;
    try {
      const [created] = (await db.execute(sql`
        insert into ${sql.identifier(table)} (${sql.join(entries.map(([name]) => sql.identifier(name)), sql`, `)})
        values (${sql.join(entries.map(cast), sql`, `)})
        returning ${sql.identifier(key)}::text as "key"
      `)) as unknown as Array<{ key: string }>;
      return created!.key;
    } catch (error) {
      const reason = error instanceof Error && error.cause instanceof Error ? error.cause.message : String(error);
      throw new Error(`Could not write a row into ${table}: ${reason}. Pass or add to CODES a value it accepts.`, {
        cause: error,
      });
    }
  }

  async function rowOf(table: string, required: boolean): Promise<string | null> {
    if (shared.has(table)) return shared.get(table)!;
    if (personTables.has(table)) return ensure(table);
    if (!required) return null;
    const created = await insert(table, {}, "workspace");
    shared.set(table, created);
    return created;
  }

  async function ensure(table: string): Promise<string | null> {
    const existing = rows.get(table);
    if (existing) return existing;
    if (pending.has(table)) return null;
    pending.add(table);
    const created = await insert(table, (await PERSON_ROWS[table]?.(input, marker, rows)) ?? {}, "person");
    pending.delete(table);
    rows.set(table, created);
    return created;
  }

  for (const table of personTables) await ensure(table);

  const id = (table: string) => {
    const known = rows.get(table);
    if (!known) throw new Error(`The person has no row in ${table}`);
    return known;
  };
  return {
    marker,
    candidateId: id("candidates"),
    applicationId: id("applications"),
    id,
    add: (table, values = {}) => insert(table, values, "person"),
  };
}

export const emailOf = (marker: string) => `${marker}@example.test`;

export const storageKey = (workspaceId: string, marker: string, kind: string) =>
  `workspaces/${workspaceId}/${kind}/${randomUUID()}/${marker}.pdf`;

/** How the app saves the address of a photo and of a resume. */
const imageUrl = (workspaceId: string, marker: string) =>
  `/api/storage/image?key=${encodeURIComponent(storageKey(workspaceId, marker, "images"))}`;
const resumeUrl = (workspaceId: string, marker: string) =>
  `/api/storage/file?key=${encodeURIComponent(storageKey(workspaceId, marker, "resumes"))}`;

/** Values the schema alone cannot tell, for the tables that reference a person. */
const PERSON_ROWS: Record<
  string,
  (
    input: { workspaceId: string; userId: string },
    marker: string,
    rows: Map<string, string>,
  ) => Values | Promise<Values>
> = {
  candidates: ({ workspaceId }, marker) => ({
    first_name: marker,
    last_name: `Person ${marker}`,
    email: emailOf(marker),
    avatar_url: imageUrl(workspaceId, marker),
    timezone: `Zone/${marker}`,
    experience_years: 7,
    custom_fields: { field: marker },
    skills: [marker],
    education_entries: [{ school: marker }],
    experience_entries: [{ company: marker }],
  }),
  // The snapshot as `createApplication` writes it.
  applications: ({ workspaceId }, marker) => ({
    status: "rejected",
    snapshot: {
      firstName: marker,
      lastName: `Person ${marker}`,
      email: emailOf(marker),
      phone: marker,
      address: marker,
      photoUrl: imageUrl(workspaceId, marker),
      headline: marker,
      linkedinUrl: `https://social.example.test/${marker}`,
      githubUrl: null,
      websiteUrl: null,
      coverLetter: marker,
      educationEntries: [{ school: marker }],
      experienceEntries: [{ company: marker }],
      resumeUrl: resumeUrl(workspaceId, marker),
      resumeFileName: `${marker}.pdf`,
      resumeFileType: "application/pdf",
      resumeFileSize: 10,
      channel: "career_site",
      attribution: { sourceParam: "newsletter", medium: "email" },
    },
  }),
  candidate_files: ({ workspaceId }, marker) => ({
    file_url: resumeUrl(workspaceId, marker),
  }),
  candidate_messages: ({ workspaceId }, marker) => ({
    attachments: [
      { filename: marker, storageKey: `mailboxes/${workspaceId}/legacy/${marker}-${randomUUID()}.pdf` },
    ],
  }),
  candidate_embeddings: () => ({ embedding: [0.1] }),
  candidate_import_rows: () => FINISHED_IMPORT_ROW,
  // A pair needs two people, in order.
  candidate_duplicate_dismissals: async ({ workspaceId }, _marker, rows) => {
    const other = randomUUID();
    await db.execute(sql`
      insert into "candidates" ("id", "workspace_id", "first_name", "last_name", "email")
      values (${other}, ${workspaceId}, 'Someone', 'Else', ${`${other}@example.test`})
    `);
    const [a, b] = [rows.get("candidates")!, other].sort();
    return { candidate_a_id: a, candidate_b_id: b };
  },
  documents: ({ workspaceId }, marker) => ({
    storage_key: storageKey(workspaceId, marker, "documents"),
    signature_provider: null,
    signature_envelope_id: null,
  }),
  document_versions: ({ workspaceId }, marker) => ({
    storage_key: storageKey(workspaceId, marker, "documents"),
  }),
  document_associations: (_input, _marker, rows) => ({ target_id: rows.get("candidates") }),
  // An active one keeps the person, on purpose. It has its own tests.
  document_legal_holds: () => ({ released_at: new Date().toISOString() }),
  mail_attachments: ({ workspaceId }, marker) => ({
    storage_key: `mailboxes/${workspaceId}/attachments/${marker}-${randomUUID()}.pdf`,
  }),
  mail_threads: (_input, marker) => ({ participant_email: emailOf(marker), mailbox_id: null }),
  dsar_requests: (_input, marker) => ({
    status: "completed",
    requested_by: emailOf(marker),
    notes: null,
    processed_by: null,
    blocked_reason: null,
    blocked_by: null,
  }),
  scorecards: () => ({ criteria: [{ label: "Communication", score: 4 }] }),
  offers: (_input, marker) => ({ status: "declined", salary_amount: 5_000, title: `Offer for ${marker}` }),
  signature_artifacts: ({ workspaceId }, marker) => ({
    storage_key: storageKey(workspaceId, marker, "signatures"),
  }),
};

export async function allTables(): Promise<string[]> {
  const tables = (await db.execute(sql`
    select c.relname as "table" from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1
  `)) as unknown as Array<{ table: string }>;
  return tables.map(({ table }) => table);
}

/** How many times each column still has the marker, by `table.column`. */
export async function findMarker(
  marker: string,
  database: Pick<typeof db, "execute"> = db,
): Promise<Record<string, number>> {
  const queries = (await allTables()).map(
    (table) => sql`
      select ${table}::text as "table", to_jsonb(t) as "row"
      from ${sql.identifier(table)} t where t::text like ${`%${marker}%`}`,
  );
  const rows = (await database.execute(sql.join(queries, sql` union all `))) as unknown as Array<{
    table: string;
    row: Record<string, unknown>;
  }>;
  const found = new Map<string, number>();
  for (const { table, row } of rows) {
    for (const [column, value] of Object.entries(row)) {
      if (!JSON.stringify(value)?.includes(marker)) continue;
      const name = `${table}.${column}`;
      found.set(name, (found.get(name) ?? 0) + 1);
    }
  }
  return Object.fromEntries([...found].sort(([a], [b]) => a.localeCompare(b)));
}

/** Every stored file the person has, wherever the key is kept. */
export async function storedFilesOf(marker: string): Promise<string[]> {
  const columns = (await db.execute(sql`
    select c.relname as "table", a.attname as "name"
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and (a.attname like '%storage_key' or c.relname || '.' || a.attname in
        ('candidate_files.file_url', 'candidates.avatar_url', 'candidate_messages.attachments', 'applications.snapshot'))
  `)) as unknown as Array<{ table: string; name: string }>;
  const rows = (await db.execute(
    sql.join(
      columns.map(
        ({ table, name }) => sql`
          select ${sql.identifier(name)}::text as "value" from ${sql.identifier(table)}
          where ${sql.identifier(name)}::text like ${`%${marker}%`}`,
      ),
      sql` union `,
    ),
  )) as unknown as Array<{ value: string }>;
  const keys = rows.flatMap(({ value }) =>
    decodeURIComponent(value).match(/(?:workspaces|mailboxes)\/[^"?&\s]+/g) ?? [],
  );
  return [...new Set(keys)].sort();
}
