import "server-only";

import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, notExists, sql } from "drizzle-orm";

import { db, notifications, tasks } from "@tryjobs/db";

import { withNotificationCopy } from "@/features/notifications/copy";

/** Tasks that fell due longer ago than this are not announced (no backlog flood). */
const LOOKBACK_DAYS = 7;
/** Rows handled per run; the scheduler calls again, so a backlog drains. */
const BATCH_SIZE = 500;

export type DueReminderResult = { due: number; notified: number };

/**
 * In-app notification for every open task whose due day has come (or passed
 * within the last week), sent to its owner exactly once per task and due date.
 *
 * Idempotent by construction: each notification carries a stable `dedupe_key`
 * (`task-due:<task>:<due day>`) under the table's unique index, so re-running,
 * overlapping runs and retried deliveries never notify twice. Moving the due
 * date makes it a new reminder. Due dates are date-only values stored at UTC
 * midnight, so a task is due from the start of that UTC day.
 */
export async function notifyDueTasks(now = new Date()): Promise<DueReminderResult> {
  const today = now.toISOString().slice(0, 10);
  const startOfToday = new Date(`${today}T00:00:00.000Z`);
  const tomorrow = new Date(startOfToday.getTime() + 86_400_000);
  const earliest = new Date(startOfToday.getTime() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000);

  const dueTasks = await db
    .select({
      id: tasks.id,
      workspaceId: tasks.workspaceId,
      ownerId: tasks.ownerId,
      title: tasks.title,
      dueDate: tasks.dueDate,
      candidateId: tasks.candidateId,
    })
    .from(tasks)
    .where(
      and(
        isNull(tasks.deletedAt),
        inArray(tasks.status, ["pending", "in_progress"]),
        isNotNull(tasks.dueDate),
        lt(tasks.dueDate, tomorrow),
        // Skip delivered reminders before limiting the batch. The unique
        // index still resolves races between concurrent runs.
        notExists(
          db.select({ id: notifications.id }).from(notifications).where(
            and(
              eq(notifications.workspaceId, tasks.workspaceId),
              eq(notifications.userId, tasks.ownerId),
              eq(notifications.dedupeKey, sql`'task-due:' || ${tasks.id} || ':' ||
                to_char(${tasks.dueDate} at time zone 'UTC', 'YYYY-MM-DD')`),
            ),
          ),
        ),
        gte(tasks.dueDate, earliest),
      ),
    )
    .orderBy(asc(tasks.dueDate), asc(tasks.id))
    .limit(BATCH_SIZE);

  if (dueTasks.length === 0) return { due: 0, notified: 0 };

  const created = await db
    .insert(notifications)
    .values(
      dueTasks.map((task) => {
        const dueDay = task.dueDate!.toISOString().slice(0, 10);
        const overdue = dueDay < today;
        return {
          workspaceId: task.workspaceId,
          userId: task.ownerId,
          type: "task.due",
          title: overdue ? `Task overdue: ${task.title}` : `Task due today: ${task.title}`,
          body: overdue ? `This task was due on ${dueDay}.` : "This task is due today.",
          href: task.candidateId
            ? `/dashboard/candidates/${task.candidateId}`
            : "/dashboard/tasks",
          metadata: withNotificationCopy(
            { taskId: task.id },
            {
              key: overdue ? "taskOverdue" : "taskDueToday",
              values: { title: task.title, dueDate: dueDay },
            },
          ),
          dedupeKey: `task-due:${task.id}:${dueDay}`,
        };
      }),
    )
    .onConflictDoNothing()
    .returning({ id: notifications.id });

  return { due: dueTasks.length, notified: created.length };
}
