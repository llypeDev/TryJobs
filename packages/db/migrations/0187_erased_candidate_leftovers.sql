-- Data only: no table changes.
--
-- Erasing a candidate used to leave copies that do not point at them with a
-- foreign key: notices, queued emails, the history of their documents and what
-- automations stored. Erasing now takes these along (see
-- apps/web/src/features/candidates/personal-data-erasure.ts); this removes what
-- is left of people who are already gone. Their stored documents and signature
-- requests go with the scheduled `retention-enforcement` job, which can also
-- delete the files.
--
-- A row goes only when a record it names no longer exists. Candidates,
-- applications, interviews, offers and tasks leave the database only when the
-- person is erased. Ids are UUIDs, so one list of the records that still exist
-- is enough whatever their table. Safe to run again.
--
-- A new installation runs every migration in one transaction, and PostgreSQL
-- refuses the enum values an earlier one added until it commits. Those are
-- compared as text, and turned into the enum only for a row that needs it.

-- 1. The empty profile a merge leaves as a redirect. Once the profile it led to
-- is gone it shows up in the trash as "Merged duplicate".
DELETE FROM "candidates" WHERE "merged_into_id" IS NULL AND "email" = 'merged-' || "id" || '@merged.invalid';
--> statement-breakpoint

-- 2. Automation runs. The run stays, as the record of what the automation did,
-- without what it stored. One still in progress stops: nobody is left to act on.
WITH "existing" AS (
  SELECT "id"::text AS "record" FROM "candidates"
  UNION ALL SELECT "id"::text FROM "tasks"
), "gone" AS MATERIALIZED (
  SELECT DISTINCT named."id"
  FROM (
    SELECT r."id", unnest(ARRAY[
      coalesce(
        r."trigger_payload"->'candidate'->>'id',
        jsonb_path_query_first(r."trigger_payload", '$.**.candidateId') #>> '{}'
      ),
      r."trigger_payload"->'task'->>'id'
    ]) AS "record"
    FROM "workflow_runs" r
  ) AS named
  WHERE named."record" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "existing" x WHERE x."record" = named."record")
), "steps" AS (
  UPDATE "workflow_run_steps" SET "action_input" = '{}', "result" = NULL
  WHERE "run_id" IN (SELECT "id" FROM "gone")
), "effects" AS (
  UPDATE "workflow_action_effects"
  SET "result" = NULL, "error" = CASE WHEN "error" ~ '^[A-Z0-9_]+$' THEN "error" END
  WHERE "run_id" IN (SELECT "id" FROM "gone")
), "attempts" AS (
  UPDATE "workflow_node_attempts" SET "error_details" = NULL
  WHERE "execution_id" IN (
    SELECT x."id" FROM "workflow_node_executions" x WHERE x."run_id" IN (SELECT "id" FROM "gone")
  )
), "executions" AS (
  UPDATE "workflow_node_executions"
  SET "input_snapshot" = NULL, "output" = NULL, "error_details" = NULL,
    "waiting_kind" = NULL, "waiting_event_name" = NULL, "waiting_resource_id" = NULL, "waiting_resource_type" = NULL,
    "finished_at" = coalesce("finished_at", now()),
    "status" = CASE WHEN "status" IN ('pending', 'running', 'waiting') THEN 'cancelled' ELSE "status" END
  WHERE "run_id" IN (SELECT "id" FROM "gone")
), "notices" AS (
  DELETE FROM "notifications" WHERE "metadata"->>'runId' IN (SELECT "id"::text FROM "gone")
), "emails" AS (
  -- Keyed `workflow:<run>:…`.
  DELETE FROM "email_outbox"
  WHERE "kind" = 'automation.email' AND split_part("dedupe_key", ':', 2) IN (SELECT "id"::text FROM "gone")
)
UPDATE "workflow_runs" r
SET "trigger_payload" = 'null', "context_snapshot" = NULL, "condition_result" = NULL,
  "error" = CASE WHEN r."error" ~ '^[A-Z0-9_]+$' THEN r."error" END,
  "status" = CASE WHEN r."status" = 'running' THEN 'cancelled'::text::"workflow_run_status" ELSE r."status" END,
  "logical_status" = CASE WHEN r."status" = 'running' AND r."engine_version" = 2 THEN 'cancelled' ELSE r."logical_status" END,
  "cancelled_at" = CASE WHEN r."status" = 'running' THEN now() ELSE r."cancelled_at" END,
  "finished_at" = coalesce(r."finished_at", now()),
  "locked_at" = NULL, "locked_by" = NULL, "lease_until" = NULL, "heartbeat_at" = NULL
WHERE r."id" IN (SELECT "id" FROM "gone");
--> statement-breakpoint

-- 3. Queued and sent emails. Most name their record only in the key. One
-- written to somebody who is a candidate today stays, whatever it was about.
WITH "existing" AS (
  SELECT "id"::text AS "record" FROM "applications"
  UNION ALL SELECT "id"::text FROM "interviews"
  UNION ALL SELECT "id"::text FROM "offers"
  UNION ALL SELECT "id"::text FROM "signature_envelopes"
  UNION ALL SELECT "id"::text FROM "dsar_requests" WHERE "candidate_id" IS NOT NULL
), "gone" AS MATERIALIZED (
  SELECT named."id"
  FROM (
    SELECT e."id", unnest(ARRAY[
      CASE WHEN split_part(e."dedupe_key", ':', 1) IN (
        'application-received', 'application-status', 'interview', 'offer',
        'privacy-request', 'native-signature', 'native-notice'
      ) THEN split_part(e."dedupe_key", ':', 2) END,
      e."payload"->>'applicationId',
      e."payload"->>'interviewId',
      e."payload"->>'offerId'
    ]) AS "record"
    FROM "email_outbox" e
  ) AS named
  WHERE named."record" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "existing" x WHERE x."record" = named."record")
)
DELETE FROM "email_outbox" e
WHERE e."id" IN (SELECT "id" FROM "gone")
  AND NOT EXISTS (
    SELECT 1 FROM "candidates" c
    WHERE c."workspace_id" = e."workspace_id" AND lower(c."email") = lower(e."payload"->>'candidateEmail')
  );
--> statement-breakpoint
-- A daily brief can name anyone. Once sent it is just a log.
DELETE FROM "email_outbox" WHERE "kind" = 'brief.digest' AND "status" NOT IN ('pending', 'processing');
--> statement-breakpoint

-- 4. Notices. Most name their record only in the link.
WITH "existing" AS (
  SELECT "id"::text AS "record" FROM "candidates"
  UNION ALL SELECT "id"::text FROM "documents"
  UNION ALL SELECT "id"::text FROM "mail_threads"
  UNION ALL SELECT "id"::text FROM "tasks"
  UNION ALL SELECT "id"::text FROM "email_outbox"
), "gone" AS MATERIALIZED (
  SELECT named."id"
  FROM (
    SELECT n."id", unnest(ARRAY[
      substring(n."href" from '^/dashboard/(?:candidates|documents)/([0-9a-f-]{36})'),
      substring(n."href" from '[?&]thread=([0-9a-f-]{36})'),
      n."metadata"->>'taskId',
      n."metadata"->>'outboxId'
    ]) AS "record"
    FROM "notifications" n
  ) AS named
  WHERE named."record" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "existing" x WHERE x."record" = named."record")
)
DELETE FROM "notifications" WHERE "id" IN (SELECT "id" FROM "gone");
--> statement-breakpoint
-- Older "New task" notices have just the title.
DELETE FROM "notifications" n
WHERE n."type" = 'task.assigned' AND n."metadata"->>'taskId' IS NULL
  AND n."metadata"->'copy'->'values'->>'title' IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "tasks" t
    WHERE t."workspace_id" = n."workspace_id" AND t."title" = n."metadata"->'copy'->'values'->>'title'
  );
--> statement-breakpoint

-- 5. History of what went with the person. A document someone deleted by hand
-- has an event that says so, and keeps its history.
WITH "existing" AS (
  SELECT "id" AS "record" FROM "candidates"
  UNION ALL SELECT "id" FROM "applications"
  UNION ALL SELECT "id" FROM "tasks"
  UNION ALL SELECT "id" FROM "documents"
  UNION ALL SELECT "entity_id" FROM "activity_events" WHERE "type" = 'document.deleted'
)
DELETE FROM "activity_events" e
WHERE e."entity_type"::text IN ('candidate', 'application', 'task', 'document')
  AND NOT EXISTS (SELECT 1 FROM "existing" x WHERE x."record" = e."entity_id");
--> statement-breakpoint

-- 6. "Possible duplicate" events on someone else's profile that name them.
WITH "gone" AS MATERIALIZED (
  SELECT e."id"
  FROM "activity_events" e
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(e."metadata"->'matches') = 'array' THEN e."metadata"->'matches' ELSE '[]' END
  ) AS match
  WHERE e."type" = 'candidate.duplicate_detected' AND match->>'candidateId' IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "candidates" c WHERE c."id"::text = match->>'candidateId')
)
DELETE FROM "activity_events" WHERE "id" IN (SELECT "id" FROM "gone");
--> statement-breakpoint

-- 7. What the assistant wrote. A daily brief is written again on the next
-- visit; a tried-out automation keeps its verdict, which publishing depends on.
UPDATE "member_briefs"
SET "summary_text" = NULL, "summary_facts_hash" = NULL, "summary_generated_at" = NULL
WHERE "summary_text" IS NOT NULL;
--> statement-breakpoint
WITH "tried" AS MATERIALIZED (
  SELECT p."id", coalesce(
    p."simulation"->'triggerContext'->'candidate'->>'id',
    jsonb_path_query_first(p."simulation"->'triggerContext', '$.**.candidateId') #>> '{}'
  ) AS "record"
  FROM "automation_ai_proposals" p
)
UPDATE "automation_ai_proposals"
SET "simulation" = "simulation" || '{"scenarios": [], "triggerContext": {}, "conditionContext": null}'
WHERE "id" IN (
  SELECT "id" FROM "tried"
  WHERE "record" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "candidates" c WHERE c."id"::text = "tried"."record")
);
