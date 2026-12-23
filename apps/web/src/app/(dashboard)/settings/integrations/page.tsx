import { FileInput, FileSpreadsheet, PencilIcon, PlugIcon, RssIcon, WebhookIcon } from "lucide-react";
import type { ComponentType } from "react";
import { getTranslations } from "next-intl/server";

import {
  AshbyLogo,
  CloudflareLogo,
  DocuSealLogo,
  HCaptchaLogo,
  JoinLogo,
  LeverLogo,
  ReCaptchaLogo,
  TheSvgLogo,
  WorkableLogo,
} from "@/components/ui/icons/brands";
import { OAuthFeedback } from "@/components/OAuthFeedback";
import {
  IntegrationMarketplace,
  type MarketplaceGroup,
  type MarketplaceIntegration,
} from "@/features/workspaces/IntegrationMarketplace";
import {
  CATEGORY_ORDER,
  INTEGRATIONS,
  getIntegrationStatuses,
  getWorkspaceContext,
  isConnected,
  type IntegrationSlug,
} from "@/features/workspaces/integrations-registry";
import { localizeIntegration } from "@/features/workspaces/integration-copy";
import { integrationHealthKeyForSlug } from "@/features/integrations/health/registry-mapping";
import { JOB_BOARDS, jobBoardStatus, RECEIVED_WINDOW_DAYS } from "@/features/job-boards/catalog";
import { getJobBoardSettings } from "@/features/job-boards/data";
import { jobBoardLogo } from "@/features/job-boards/JobBoardLogo";
import { getReceivedApplications } from "@/features/job-boards/received";
import { requirePagePermission } from "@/features/workspaces/permissions-server";
import { SectionHeader } from "@/features/workspaces/settings-ui";
import { Card } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";

export const dynamic = "force-dynamic";

type Logo = ComponentType<{ className?: string }>;

function svgBrand(slug: string, alt: string, variant = "default"): Logo {
  return function SvgBrand({ className }: { className?: string }) {
    return (
      <TheSvgLogo
        slug={slug}
        alt={alt}
        variant={variant}
        className={className}
      />
    );
  };
}

const INTEGRATION_LOGOS: Record<IntegrationSlug, Logo> = {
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
  // House feature: a feed glyph.
  "job-feeds": RssIcon,
  zapier: svgBrand("zapier", "Zapier"),
  // House feature: a webhook glyph, never another vendor's logo.
  webhooks: WebhookIcon,
  "tryjobs-sign": PencilIcon,
  docuseal: DocuSealLogo,
  turnstile: CloudflareLogo,
  recaptcha: ReCaptchaLogo,
  hcaptcha: HCaptchaLogo,
};

const GreenhouseImportLogo = svgBrand("greenhouse", "Greenhouse");

type Importer = {
  id: string;
  /** Vendor or product name. Omitted when the label is translated. */
  name?: string;
  logo: Logo;
  logoClassName?: string;
  href: string;
};

const IMPORTERS: Importer[] = [
  {
    id: "csv",
    logo: FileSpreadsheet,
    href: "/dashboard/candidates?import=csv",
  },
  {
    id: "greenhouse",
    name: "Greenhouse",
    logo: GreenhouseImportLogo,
    href: "/dashboard/candidates?import=greenhouse",
  },
  {
    id: "workable",
    name: "Workable",
    logo: WorkableLogo,
    logoClassName: "size-6",
    href: "/dashboard/candidates?import=workable",
  },
  {
    id: "ashby",
    name: "Ashby",
    logo: AshbyLogo,
    logoClassName: "size-6",
    href: "/dashboard/candidates?import=ashby",
  },
  {
    id: "lever",
    name: "Lever",
    logo: LeverLogo,
    logoClassName: "size-6",
    href: "/dashboard/candidates?import=lever",
  },
  {
    id: "join",
    name: "JOIN.com",
    logo: JoinLogo,
    logoClassName: "size-6",
    href: "/dashboard/candidates?import=join",
  },
  {
    id: "pandape",
    name: "Pandapé",
    logo: FileInput,
    href: "/dashboard/jobs/import/pandape",
  },
];

export default async function IntegrationsSettingsPage() {
  const t = await getTranslations("pages.settingsIntegrations.page");
  const tIntegrations = await getTranslations("labels.integrations");
  await requirePagePermission("integrations:manage");
  const { organization } = await getWorkspaceContext();
  const [statuses, boardSettings, received, tBoards] = await Promise.all([
    getIntegrationStatuses(organization.id),
    getJobBoardSettings(organization.id),
    getReceivedApplications(),
    getTranslations("features.jobBoards"),
  ]);
  /** "12 applications in the last 90 days", for a job site that brought some. */
  const receivedNote = (slug: string) => {
    const count = received?.get(slug)?.integration;
    return count ? tBoards("received.card", { count, days: RECEIVED_WINDOW_DAYS }) : undefined;
  };
  const integrationsConfigured = INTEGRATIONS.some(
    (i) => !i.comingSoon && isConnected(i.slug, statuses),
  );

  // Job sites come one by one, each with its own logo and settings, then the
  // feed for every other site (the registry's only "distribution" entry).
  const jobSites: MarketplaceIntegration[] = JOB_BOARDS.map((board) => {
    const status = jobBoardStatus(board, boardSettings[board.id]);
    return {
      id: board.id,
      name: board.name,
      description: tBoards(board.id === "linkedin" ? "cards.linkedin" : `cards.${board.mode}`),
      logo: jobBoardLogo(board.id),
      logoClassName: "size-6",
      href: `/settings/integrations/${board.id}`,
      status: status === "off" ? "available" : status === "waiting" ? "attention" : "connected",
      stateLabel: status === "off" ? undefined : tBoards(`status.${status}`),
      note: receivedNote(board.id),
    };
  });

  const marketplaceGroups: MarketplaceGroup[] = CATEGORY_ORDER.map(
    (category) => ({
      label: tIntegrations(`categories.${category}`),
      integrations: INTEGRATIONS.filter(
        (i) => i.category === category,
      ).map<MarketplaceIntegration>((i) => {
        const copy = localizeIntegration(i, tIntegrations);
        const connected = isConnected(i.slug, statuses);
        const healthKey = integrationHealthKeyForSlug(i.slug);
        const health = healthKey ? statuses.health[healthKey] : null;
        return {
          id: i.slug,
          name: copy.name,
          description: copy.description,
          logo: INTEGRATION_LOGOS[i.slug],
          logoClassName: i.logoClassName,
          tileSurface: i.tileSurface,
          href: i.externalHref ?? `/settings/integrations/${i.slug}`,
          note: receivedNote(i.slug),
          status: i.comingSoon
            ? "coming-soon"
            : health?.reconnectRequired
              ? "reconnect"
              : health?.state === "degraded" || health?.state === "error"
                ? "attention"
                : connected
                  ? "connected"
                  : "available",
        };
      }),
    }),
  )
    .map((group, index) =>
      CATEGORY_ORDER[index] === "distribution"
        ? { ...group, integrations: [...jobSites, ...group.integrations] }
        : group,
    )
    .filter((g) => g.integrations.length > 0);

  const importAction = t("importAction");

  const importerGroups: MarketplaceGroup[] = [
    {
      label: t("groups.sources"),
      integrations: IMPORTERS.map<MarketplaceIntegration>((i) => ({
        id: i.id,
        name: i.name ?? t("importers.csv.name"),
        description: t(`importers.${i.id}.description`),
        logo: i.logo,
        logoClassName: i.logoClassName,
        href: i.href,
        actionLabel: importAction,
        status: "available",
      })),
    },
  ];

  return (
    <Card className="gap-10 p-6 sm:p-8">
      <OAuthFeedback />

      <div className="border-b border-hairline pb-5">
        <SectionHeader
          icon={PlugIcon}
          title={t("title")}
          badge={
            <StatusPill tone={integrationsConfigured ? "success" : "neutral"}>
              {integrationsConfigured ? t("configured") : t("notConfigured")}
            </StatusPill>
          }
          description={t("description")}
        />
      </div>

      <IntegrationMarketplace groups={marketplaceGroups} />

      <section className="space-y-4 border-t border-hairline pt-8">
        <div className="space-y-0.5">
          <h2 className="text-heading font-semibold text-near-ink">
            {t("migration.title")}
          </h2>
          <p className="text-small text-soft-ink">
            {t("migration.description")}
          </p>
        </div>

        <IntegrationMarketplace groups={importerGroups} />
      </section>
    </Card>
  );
}
