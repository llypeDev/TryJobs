import "server-only";

import { eq, sql } from "drizzle-orm";

import { db, webhookDeliveries } from "@tryjobs/db";

import { deliveryRetentionDays } from "@/server/delivery-retention";

/** Rows removed per run, so the first run on an old install stays short. */
const PURGE_BATCH_SIZE = 5_000;

/**
 * Keep the delivery history bounded: every payload is a copy of the hiring data
 * it announced. A row still waiting this long belongs to a paused endpoint and
 * is not worth sending any more, so only one being sent right now is spared.
 *
 * It goes through the endpoints so each one uses the (endpoint_id, created_at)
 * index; there is none on created_at alone.
 */
export async function purgeOldWebhookDeliveries(
  batchSize = PURGE_BATCH_SIZE,
): Promise<number> {
  const retentionDays = deliveryRetentionDays(
    process.env.WEBHOOK_DELIVERY_RETENTION_DAYS,
  );
  const deleted = await db.execute(sql`
    delete from "webhook_deliveries"
    where "id" in (
      select delivery."id"
      from "webhook_endpoints" as endpoint
      inner join "webhook_deliveries" as delivery
        on delivery."endpoint_id" = endpoint."id"
      where delivery."created_at" < now() - make_interval(days => ${retentionDays})
        and delivery."status" <> 'processing'
      limit ${batchSize}
    )
    returning "id"
  `);
  return deleted.length;
}

/**
 * Up to 0.13.0 a delivery that ran out of attempts was stored as `exhausted`, a
 * status the settings screen, the API filter and the metrics do not know. Give
 * those rows the documented one. Finds nothing once an install has run it.
 */
export async function repairExhaustedDeliveries(): Promise<number> {
  const repaired = await db
    .update(webhookDeliveries)
    .set({ status: "dead_letter" })
    .where(eq(webhookDeliveries.status, "exhausted"))
    .returning({ id: webhookDeliveries.id });
  return repaired.length;
}
