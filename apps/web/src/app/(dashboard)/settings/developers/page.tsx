import { API_SCOPES, PUBLISHABLE_SCOPES } from "@tryjobs/api";

import { getCareerSiteLocale } from "@/features/career-page/site-locale";
import { embedWidgetStrings } from "@/features/career-page/widget-strings";
import { DevelopersSettings } from "@/features/developers/DevelopersSettings";
import {
  getLastWebhookDelivery,
  listApiKeysWithStatus,
  listWebhookDeliveries,
  listWebhookEndpoints,
  serializeWebhookEndpoint,
} from "@/features/developers/data";
import { getWorkspaceContext } from "@/features/workspaces/context";
import {
  getRolePermissions,
  requirePagePermission,
} from "@/features/workspaces/permissions-server";
import {
  WEBHOOK_EVENTS,
  webhookEventLabelKey,
} from "@/server/webhooks/events";
import { summarizeDeliveries } from "@/features/developers/webhook-ui";
import { defaultLocale } from "@/i18n/config";
import { getTryJobsPublicOrigin } from "@/lib/public-origin";
import { getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

export default async function DevelopersSettingsPage() {
  const tWebhookEvents = await getTranslations("labels.webhooks.events");
  await requirePagePermission("integrations:manage");
  const { organization, roleKey } = await getWorkspaceContext();
  const permissions = await getRolePermissions(organization.id, roleKey);
  const canManage = permissions.includes("integrations:manage");

  const [keys, endpoints, siteLocale] = await Promise.all([
    listApiKeysWithStatus(organization.id),
    listWebhookEndpoints(organization.id),
    getCareerSiteLocale(organization.slug),
  ]);

  const webhooks = await Promise.all(
    endpoints.map(async (endpoint) => {
      const recent = await listWebhookDeliveries({
        workspaceId: organization.id,
        endpointId: endpoint.id,
        limit: 20,
      });
      return {
        ...serializeWebhookEndpoint(endpoint),
        lastDelivery: await getLastWebhookDelivery({
          workspaceId: organization.id,
          endpointId: endpoint.id,
        }),
        recent: summarizeDeliveries(recent),
      };
    }),
  );

  const appUrl = getTryJobsPublicOrigin();
  const siteText = embedWidgetStrings(siteLocale ?? defaultLocale);

  return (
    <DevelopersSettings
      canManage={canManage}
      appUrl={appUrl}
      workspaceSlug={organization.slug}
      siteText={{
        roleUnavailable: siteText.roleUnavailable,
        unsupportedResume: siteText.unsupportedResume,
      }}
      apiKeys={keys}
      webhooks={webhooks}
      scopes={[...API_SCOPES]}
      publishableScopes={[...PUBLISHABLE_SCOPES]}
      webhookEvents={WEBHOOK_EVENTS.map((event) => ({
        value: event,
        label: tWebhookEvents(webhookEventLabelKey(event)),
      }))}
    />
  );
}
