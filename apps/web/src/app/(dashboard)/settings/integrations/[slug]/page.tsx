import { notFound, redirect } from "next/navigation";
import type { Metadata, Route } from "next";
import type { ComponentType, ReactNode } from "react";
import { getTranslations } from "next-intl/server";

import { TheSvgLogo } from "@/components/ui/icons/brands";
import {
  CloudflareLogo,
  DocuSealLogo,
  HCaptchaLogo,
  ReCaptchaLogo,
} from "@/components/ui/icons/brands";
import { BadgeCheckIcon, RssIcon } from "lucide-react";
import { DemoLockedNotice } from "@/features/demo/DemoLockedNotice";
import type { IntegrationHealthView } from "@/features/integrations/health/model";
import { integrationHealthKeyForSlug } from "@/features/integrations/health/registry-mapping";
import { CalConnectPanel } from "@/features/workspaces/CalConnectPanel";
import { DiscordConnectPanel } from "@/features/workspaces/DiscordConnectPanel";
import { EsignConnectPanel } from "@/features/workspaces/EsignConnectPanel";
import { TryJobsSignConnectPanel } from "@/features/workspaces/TryJobsSignConnectPanel";
import { GCalConnectPanel } from "@/features/workspaces/GCalConnectPanel";
import { GoogleMeetConnectPanel } from "@/features/workspaces/GoogleMeetConnectPanel";
import { JitsiConnectPanel } from "@/features/workspaces/JitsiConnectPanel";
import { MicrosoftTeamsConnectPanel } from "@/features/workspaces/MicrosoftTeamsConnectPanel";
import { OutlookConnectPanel } from "@/features/workspaces/OutlookConnectPanel";
import { SlackConnectPanel } from "@/features/workspaces/SlackConnectPanel";
import { TelegramConnectPanel } from "@/features/workspaces/TelegramConnectPanel";
import { CaptchaConnectPanel } from "@/features/workspaces/CaptchaConnectPanel";
import { ZoomConnectPanel } from "@/features/workspaces/ZoomConnectPanel";
import { getJobBoard } from "@/features/job-boards/catalog";
import { getJobBoardPanelData } from "@/features/job-boards/data";
import { JobBoardPanel } from "@/features/job-boards/JobBoardPanel";
import {
  getReceivedApplications,
  NO_APPLICATIONS,
  OTHER_JOB_SITES,
} from "@/features/job-boards/received";
import { JobFeedsPanel } from "@/features/job-feeds/JobFeedsPanel";
import { getJobFeedsPanelData } from "@/features/job-feeds/data";
import {
  getIntegration,
  getIntegrationStatuses,
  getWorkspaceContext,
  type IntegrationDefinition,
  type IntegrationSlug,
} from "@/features/workspaces/integrations-registry";
import { localizeIntegration } from "@/features/workspaces/integration-copy";
import { requirePagePermission } from "@/features/workspaces/permissions-server";
import { getWorkspaceCalStatus } from "@/lib/cal/config";
import { getWorkspaceEsignStatus } from "@/lib/esign/config";
import { getWorkspaceGCalStatus } from "@/lib/gcal/config";
import { getWorkspaceJitsiStatus } from "@/lib/jitsi/config";
import { getWorkspaceChatStatus } from "@/lib/notify/config";
import { getWorkspaceOutlookStatus } from "@/lib/outlook/config";
import { getWorkspaceSlackStatus } from "@/lib/slack/config";
import { getWorkspaceTelegramStatus } from "@/lib/telegram/config";
import { getWorkspaceCaptchaStatus } from "@/lib/captcha";
import { getZoomConfig } from "@/lib/zoom/config";
import {
  getEsignWebhookBaseUrl,
  getTryJobsPublicOrigin,
} from "@/lib/public-origin";
import { buildEsignWebhookUrl } from "@/lib/esign/webhook-url";
import { isDemoMode } from "@tryjobs/config";
import {
  WEBHOOK_EVENTS,
  webhookEventLabelKey,
} from "@/server/webhooks/events";
import { BrandTile } from "@/components/ui/brand-tile";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/PageHeader";

export const dynamic = "force-dynamic";

type Logo = ComponentType<{ className?: string }>;

function svgBrand(slug: string, alt: string, variant = "default"): Logo {
  return function SvgBrand({ className }: { className?: string }) {
    return (
      <TheSvgLogo slug={slug} alt={alt} variant={variant} className={className} />
    );
  };
}

const DETAIL_LOGOS: Record<IntegrationSlug, Logo> = {
  cal: svgBrand("caldotcom", "Cal.com", "dark"),
  "google-calendar": svgBrand("google-calendar", "Google Calendar"),
  "google-meet": svgBrand("google-meet", "Google Meet"),
  "outlook-calendar": svgBrand("microsoft-outlook", "Microsoft Outlook"),
  "microsoft-teams": svgBrand("microsoft-teams", "Microsoft Teams"),
  zoom: svgBrand("zoom", "Zoom"),
  jitsi: svgBrand("jitsi", "Jitsi"),
  slack: svgBrand("slack", "Slack"),
  outlook: svgBrand("microsoft-outlook", "Microsoft Outlook"),
  discord: svgBrand("discord", "Discord"),
  telegram: svgBrand("telegram", "Telegram"),
  gmail: svgBrand("gmail", "Gmail"),
  "job-feeds": RssIcon,
  zapier: svgBrand("zapier", "Zapier"),
  webhooks: svgBrand("zapier", "Webhooks"),
  "tryjobs-sign": BadgeCheckIcon,
  docuseal: DocuSealLogo,
  turnstile: CloudflareLogo,
  recaptcha: ReCaptchaLogo,
  hcaptcha: HCaptchaLogo,
};

type DetailPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: DetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = getIntegration(slug);
  const name =
    getJobBoard(slug)?.name ??
    (entry && localizeIntegration(entry, await getTranslations("labels.integrations")).name);
  if (!name) return {};
  const t = await getTranslations("pages.settingsIntegrationsSlug.page");
  return { title: t("metaTitle", { name }) };
}

export default async function IntegrationDetailPage({
  params,
}: DetailPageProps) {
  await requirePagePermission("integrations:manage");
  const { slug } = await params;

  const board = getJobBoard(slug);
  if (board) {
    const { organization, role } = await getWorkspaceContext();
    const [data, received] = await Promise.all([
      getJobBoardPanelData(organization.id, board),
      getReceivedApplications(board.id),
    ]);
    if (!data) notFound();
    const demoLocked = isDemoMode();
    const t = await getTranslations("pages.settingsIntegrationsSlug.page");
    return (
      <div className="space-y-6">
        {demoLocked ? <DemoLockedNotice>{t("demoLocked")}</DemoLockedNotice> : null}
        <JobBoardPanel
          boardId={board.id}
          data={data}
          received={received && (received.get(board.id) ?? NO_APPLICATIONS)}
          canEdit={(role === "owner" || role === "admin") && !demoLocked}
        />
      </div>
    );
  }

  const entry = getIntegration(slug);
  if (!entry) notFound();

  // Automation entries live in the developers surface, not here.
  if (entry.externalHref) redirect(entry.externalHref as Route);
  const integration = localizeIntegration(entry, await getTranslations("labels.integrations"));

  const { organization, role } = await getWorkspaceContext();
  const demoLocked = isDemoMode();
  const canEdit = (role === "owner" || role === "admin") && !demoLocked;

  const tWebhookEvents = await getTranslations("labels.webhooks.events");
  const eventOptions = WEBHOOK_EVENTS.map((event) => ({
    value: event,
    label: tWebhookEvents(webhookEventLabelKey(event)),
  }));

  const appUrl = getTryJobsPublicOrigin();
  const webhookUrl = appUrl
    ? `${appUrl}/api/webhooks/cal?ws=${organization.id}`
    : null;

  const statuses = await getIntegrationStatuses(organization.id);
  const healthKey = integrationHealthKeyForSlug(integration.slug);
  const t = await getTranslations("pages.settingsIntegrationsSlug.page");
  const tNav = await getTranslations("shell.settingsNav");

  const panel = await renderPanel(integration, {
    organizationId: organization.id,
    canEdit,
    eventOptions,
    webhookUrl,
    health: healthKey ? statuses.health[healthKey] : undefined,
  });

  return (
    // The integration header carries the one way back to the catalogue.
    <div className="space-y-6">
      {demoLocked ? (
        <DemoLockedNotice>{t("demoLocked")}</DemoLockedNotice>
      ) : null}

      {panel ?? (
        <ComingSoon
          integration={integration}
          title={t("comingSoon")}
          description={t("comingSoonDescription")}
          backLabel={tNav("integrations")}
        />
      )}
    </div>
  );
}

function ComingSoon({
  integration,
  title,
  description,
  backLabel,
}: {
  integration: IntegrationDefinition;
  title: string;
  description: string;
  backLabel: string;
}) {
  const Logo = DETAIL_LOGOS[integration.slug];
  return (
    <>
      <PageHeader
        className="border-b border-hairline pb-6"
        back={{ href: "/settings/integrations", label: backLabel }}
        leading={
          <BrandTile
            size="xl"
            logo={Logo}
            logoClassName={integration.logoClassName}
            surface={integration.tileSurface}
          />
        }
        title={integration.name}
        description={integration.detail}
      />
      <EmptyState variant="filtered" title={title} description={description} />
    </>
  );
}

async function renderPanel(
  integration: IntegrationDefinition,
  ctx: {
    organizationId: string;
    canEdit: boolean;
    eventOptions: { value: string; label: string }[];
    webhookUrl: string | null;
    health?: IntegrationHealthView;
  },
): Promise<ReactNode | null> {
  switch (integration.slug) {
    case "job-feeds": {
      const [data, received] = await Promise.all([
        getJobFeedsPanelData(ctx.organizationId),
        getReceivedApplications(),
      ]);
      if (!data) return null;
      return (
        <JobFeedsPanel
          {...data}
          received={received && (received.get(OTHER_JOB_SITES) ?? NO_APPLICATIONS)}
          canEdit={ctx.canEdit}
          description={integration.detail}
        />
      );
    }
    case "cal": {
      const status = await getWorkspaceCalStatus(ctx.organizationId);
      return (
        <CalConnectPanel
          status={status}
          canEdit={ctx.canEdit}
          webhookUrl={ctx.webhookUrl}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "google-calendar": {
      const status = await getWorkspaceGCalStatus(ctx.organizationId);
      return (
        <GCalConnectPanel
          health={ctx.health}
          status={status}
          canEdit={ctx.canEdit}
          workspaceId={ctx.organizationId}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "google-meet": {
      const status = await getWorkspaceGCalStatus(ctx.organizationId);
      return (
        <GoogleMeetConnectPanel
          health={ctx.health}
          status={status}
          canEdit={ctx.canEdit}
          workspaceId={ctx.organizationId}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "jitsi": {
      const status = await getWorkspaceJitsiStatus(ctx.organizationId);
      return (
        <JitsiConnectPanel
          health={ctx.health}
          status={status}
          canEdit={ctx.canEdit}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "slack": {
      const status = await getWorkspaceSlackStatus(ctx.organizationId);
      return (
        <SlackConnectPanel
          health={ctx.health}
          status={status}
          events={ctx.eventOptions}
          canEdit={ctx.canEdit}
          workspaceId={ctx.organizationId}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "discord": {
      const status = await getWorkspaceChatStatus(ctx.organizationId);
      return (
        <DiscordConnectPanel
          status={status}
          events={ctx.eventOptions}
          canEdit={ctx.canEdit}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "telegram": {
      const status = await getWorkspaceTelegramStatus(ctx.organizationId);
      return (
        <TelegramConnectPanel
          health={ctx.health}
          status={status}
          events={ctx.eventOptions}
          canEdit={ctx.canEdit}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "outlook":
    case "outlook-calendar": {
      const status = await getWorkspaceOutlookStatus(ctx.organizationId);
      return (
        <OutlookConnectPanel
          health={ctx.health}
          status={status}
          events={ctx.eventOptions}
          canEdit={ctx.canEdit}
          workspaceId={ctx.organizationId}
          name={integration.name}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "microsoft-teams": {
      const status = await getWorkspaceOutlookStatus(ctx.organizationId);
      return (
        <MicrosoftTeamsConnectPanel
          health={ctx.health}
          status={status}
          canEdit={ctx.canEdit}
          workspaceId={ctx.organizationId}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "zoom": {
      const config = await getZoomConfig(ctx.organizationId);
      return (
        <ZoomConnectPanel
          health={ctx.health}
          config={config}
          canEdit={ctx.canEdit}
          workspaceId={ctx.organizationId}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "tryjobs-sign": {
      const status = await getWorkspaceEsignStatus(ctx.organizationId);
      return (
        <TryJobsSignConnectPanel
          status={status}
          canEdit={ctx.canEdit}
          tileSurface={integration.tileSurface}
          description={integration.detail}
          docusealConnected={status.enabled && status.hasToken}
        />
      );
    }
    case "docuseal": {
      const status = await getWorkspaceEsignStatus(ctx.organizationId);
      const webhookUrl = status.webhookSecret
        ? buildEsignWebhookUrl(getEsignWebhookBaseUrl(), ctx.organizationId)
        : null;
      return (
        <EsignConnectPanel
          health={ctx.health}
          status={status}
          canEdit={ctx.canEdit}
          webhookUrl={webhookUrl}
          webhookSecret={status.webhookSecret}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    case "turnstile":
    case "recaptcha":
    case "hcaptcha": {
      const status = await getWorkspaceCaptchaStatus(ctx.organizationId);
      return (
        <CaptchaConnectPanel
          provider={integration.slug}
          status={status}
          canEdit={ctx.canEdit}
          tileSurface={integration.tileSurface}
          description={integration.detail}
        />
      );
    }
    default:
      return null;
  }
}
