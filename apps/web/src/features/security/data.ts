import "server-only";

import { and, desc, eq, gte, ilike, lte, not, or, sql } from "drizzle-orm";
import { db, auditLogs, passkeys, workspaceSettings } from "@tryjobs/db";
import {
  namesHiddenApplicationSql,
  namesHiddenJobSql,
  uuidOrNull,
  type WorkspaceSearchActor,
} from "@/features/search/scope";
import type { AuditSeverity } from "@/lib/audit-log";
import { sanitizeAuditMetadata } from "@/lib/audit-log";

export async function getSecurityPasskeys(userId: string) {
  const rows = await db
    .select()
    .from(passkeys)
    .where(eq(passkeys.userId, userId));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    deviceType: r.deviceType,
    backedUp: r.backedUp,
    createdAt: r.createdAt.toISOString(),
    lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
  }));
}

export async function getWorkspaceSecuritySettings(workspaceId: string) {
  const [row] = await db
    .select({
      require2fa: workspaceSettings.require2fa,
      ipAllowlist: workspaceSettings.securityIpAllowlist,
      allowedDomains: workspaceSettings.securityAllowedDomains,
      riskDetectionEnabled: workspaceSettings.securityRiskDetectionEnabled,
      reauthMinutes: workspaceSettings.securityReauthMinutes,
      requirePasskey: workspaceSettings.securityRequirePasskey,
    })
    .from(workspaceSettings)
    .where(eq(workspaceSettings.organizationId, workspaceId))
    .limit(1);
  return {
    require2fa: row?.require2fa ?? false,
    ipAllowlist: Array.isArray(row?.ipAllowlist) ? row.ipAllowlist as string[] : [],
    allowedDomains: Array.isArray(row?.allowedDomains) ? row.allowedDomains as string[] : [],
    riskDetectionEnabled: row?.riskDetectionEnabled ?? true,
    reauthMinutes: row?.reauthMinutes ?? 15,
    requirePasskey: row?.requirePasskey ?? false,
  };
}

export type AuditLogFilters = {
  query?: string;
  action?: string;
  resourceType?: string;
  severity?: AuditSeverity;
  from?: Date;
  to?: Date;
  limit?: number;
};

/** Largest audit log export. The UI page never asks for more than its default page. */
export const AUDIT_LOG_MAX_ROWS = 50_000;

/**
 * The audit log as `viewer` may read it: entries about a confidential job
 * hidden from them, or about an application to one, are left out.
 */
export async function getWorkspaceAuditLogs(
  workspaceId: string,
  viewer: WorkspaceSearchActor,
  filters: AuditLogFilters = {},
) {
  const jobId = sql`case when ${auditLogs.resourceType} = 'job' then ${auditLogs.resourceId} else ${auditLogs.metadata} ->> 'jobId' end`;
  const applicationId = sql`case when ${auditLogs.resourceType} = 'application' then ${auditLogs.resourceId} else ${auditLogs.metadata} ->> 'applicationId' end`;
  const query = filters.query?.trim();
  const rows = await db
    .select()
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.workspaceId, workspaceId),
        not(namesHiddenJobSql(viewer, uuidOrNull(jobId))),
        not(namesHiddenApplicationSql(viewer, uuidOrNull(applicationId))),
        filters.action ? ilike(auditLogs.action, `%${filters.action.trim()}%`) : undefined,
        filters.resourceType
          ? ilike(auditLogs.resourceType, `%${filters.resourceType.trim()}%`)
          : undefined,
        filters.severity ? eq(auditLogs.severity, filters.severity) : undefined,
        filters.from ? gte(auditLogs.createdAt, filters.from) : undefined,
        filters.to ? lte(auditLogs.createdAt, filters.to) : undefined,
        query
          ? or(
              ilike(auditLogs.action, `%${query}%`),
              ilike(auditLogs.actorEmail, `%${query}%`),
              ilike(auditLogs.resourceType, `%${query}%`),
              ilike(auditLogs.ipAddress, `%${query}%`),
            )
          : undefined,
      ),
    )
    .orderBy(desc(auditLogs.createdAt))
    // Exports ask for one row past their cap, to detect a truncated result.
    .limit(Math.min(Math.max(filters.limit ?? 200, 1), AUDIT_LOG_MAX_ROWS + 1));

  return rows.map((r) => ({
    id: r.id,
    actorEmail: r.actorEmail,
    action: r.action,
    resourceType: r.resourceType,
    resourceId: r.resourceId,
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    metadata: sanitizeAuditMetadata(
      r.metadata as Record<string, unknown> | undefined,
    ),
    severity: r.severity,
    createdAt: r.createdAt.toISOString(),
  }));
}
