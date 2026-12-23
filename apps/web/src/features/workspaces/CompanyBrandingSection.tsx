"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "@/lib/notification-island/toast";

import {
  updateWorkspaceBoardBrandingAction,
  updateWorkspaceProfileAction,
} from "@/features/workspaces/actions";
import {
  DEFAULT_BOARD_PRIMARY_COLOR,
  type LogoStyle,
} from "@/features/workspaces/board";
import type { WorkspaceBranding } from "@/features/workspaces/data";
import type { WorkspaceRole } from "@/features/workspaces/roles";
import { SectionHeader } from "@/features/workspaces/settings-ui";
import { FileDropzone } from "@/components/ui/FileDropzone";
import { LogoUpload } from "@/components/ui/LogoUpload";
import {
  ArrowUpRightIcon,
  Building2Icon,
  PaletteIcon,
} from "lucide-react";
import { FormFooter } from "@/components/ui/form-footer";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SettingRow } from "@/components/ui/setting-row";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const initialActionState = { success: false } as {
  success: boolean;
  error?: string;
};

function useActionToast(
  state: { success: boolean; error?: string },
  successMessage: string,
) {
  const previous = useRef(state);
  useEffect(() => {
    if (state === previous.current) return;
    previous.current = state;
    if (state.success) toast.success(successMessage);
    else if (state.error) toast.error(state.error);
  }, [state, successMessage]);
}

type SegmentedOption<T extends string> = { value: T; label: string };

function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="inline-flex rounded-[var(--radius-btn)] bg-card-inset p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors sm:px-3.5 disabled:cursor-not-allowed disabled:opacity-60",
            value === option.value
              ? "bg-pure-snow text-near-ink shadow-[var(--shadow-card)]"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function CompanyBrandingSection({
  workspace,
  currentRole,
}: {
  workspace: WorkspaceBranding;
  currentRole: WorkspaceRole;
}) {
  const canEdit = currentRole === "owner" || currentRole === "admin";
  const t = useTranslations("features.workspaces.companyBrandingSection");

  const [profileState, profileAction, savingProfile] = useActionState(
    updateWorkspaceProfileAction,
    initialActionState,
  );
  const [brandingState, brandingAction, savingBranding] = useActionState(
    updateWorkspaceBoardBrandingAction,
    initialActionState,
  );
  useActionToast(profileState, t("identitySaved"));
  useActionToast(brandingState, t("brandSaved"));

  const identityFormRef = useRef<HTMLFormElement>(null);
  const shouldAutoSaveLogo = useRef(false);

  const [name, setName] = useState(workspace.name);
  const [logoUrl, setLogoUrl] = useState(workspace.logoUrl ?? "");

  // Auto-save only after an actual uploader interaction. Tracking the intent
  // separately from logoUrl avoids submitting on the initial render (and on
  // React StrictMode's development-only effect replay).
  useEffect(() => {
    if (!shouldAutoSaveLogo.current) return;
    shouldAutoSaveLogo.current = false;
    identityFormRef.current?.requestSubmit();
  }, [logoUrl]);
  const [tagline, setTagline] = useState(workspace.tagline ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(workspace.websiteUrl ?? "");
  const [heroImageUrl, setHeroImageUrl] = useState(workspace.heroImageUrl ?? "");
  const [jobHeroImageUrl, setJobHeroImageUrl] = useState(workspace.jobHeroImageUrl ?? "");
  const [portalHeroImageUrl, setPortalHeroImageUrl] = useState(
    workspace.portalHeroImageUrl ?? "",
  );
  const [primaryColor, setPrimaryColor] = useState(
    workspace.primaryColor ?? DEFAULT_BOARD_PRIMARY_COLOR,
  );
  const [sidebarLogoStyle, setSidebarLogoStyle] = useState<LogoStyle>(
    workspace.sidebarLogoStyle,
  );
  const [sidebarLogoUrl, setSidebarLogoUrl] = useState(
    workspace.sidebarLogoUrl ?? "",
  );
  const [sidebarLogoDarkUrl, setSidebarLogoDarkUrl] = useState(
    workspace.sidebarLogoDarkUrl ?? "",
  );
  const [hideTryJobsBranding, setHideTryJobsBranding] = useState(
    workspace.hideTryJobsBranding,
  );
  const [timezone, setTimezone] = useState(workspace.timezone ?? "UTC");
  const timezoneOptions = useMemo(() => {
    const zones = typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : [];
    return [...new Set(["UTC", ...zones, timezone])];
  }, [timezone]);

  const savedPrimaryColor = workspace.primaryColor ?? DEFAULT_BOARD_PRIMARY_COLOR;
  // One save model: each group of fields saves from its footer, which stays
  // disabled until something in the group changed.
  const identityDirty =
    name !== workspace.name ||
    // Saved on upload; still dirty here only if that save failed.
    logoUrl !== (workspace.logoUrl ?? "") ||
    timezone !== (workspace.timezone ?? "UTC") ||
    sidebarLogoStyle !== workspace.sidebarLogoStyle ||
    sidebarLogoUrl !== (workspace.sidebarLogoUrl ?? "") ||
    sidebarLogoDarkUrl !== (workspace.sidebarLogoDarkUrl ?? "");
  const brandDirty =
    tagline !== (workspace.tagline ?? "") ||
    websiteUrl !== (workspace.websiteUrl ?? "") ||
    heroImageUrl !== (workspace.heroImageUrl ?? "") ||
    jobHeroImageUrl !== (workspace.jobHeroImageUrl ?? "") ||
    portalHeroImageUrl !== (workspace.portalHeroImageUrl ?? "") ||
    primaryColor !== savedPrimaryColor ||
    hideTryJobsBranding !== workspace.hideTryJobsBranding;

  function discardIdentity() {
    setName(workspace.name);
    setLogoUrl(workspace.logoUrl ?? "");
    setTimezone(workspace.timezone ?? "UTC");
    setSidebarLogoStyle(workspace.sidebarLogoStyle);
    setSidebarLogoUrl(workspace.sidebarLogoUrl ?? "");
    setSidebarLogoDarkUrl(workspace.sidebarLogoDarkUrl ?? "");
  }

  function discardBrand() {
    setTagline(workspace.tagline ?? "");
    setWebsiteUrl(workspace.websiteUrl ?? "");
    setHeroImageUrl(workspace.heroImageUrl ?? "");
    setJobHeroImageUrl(workspace.jobHeroImageUrl ?? "");
    setPortalHeroImageUrl(workspace.portalHeroImageUrl ?? "");
    setPrimaryColor(savedPrimaryColor);
    setHideTryJobsBranding(workspace.hideTryJobsBranding);
  }

  const previewColor = /^#[0-9a-fA-F]{6}$/.test(primaryColor)
    ? primaryColor
    : DEFAULT_BOARD_PRIMARY_COLOR;

  return (
    <div className="grid w-full items-start gap-6 xl:grid-cols-2">
      {/* ── Identity ─────────────────────────────────────────────────── */}
      <Card className="gap-6 p-6 sm:p-8">
        <SectionHeader
          icon={Building2Icon}
          title={t("identityTitle")}
          description={t("identityDescription")}
        />

        <form
          ref={identityFormRef}
          action={profileAction}
          className="space-y-6"
        >
          <input type="hidden" name="logoUrl" value={logoUrl} />
          <input type="hidden" name="sidebarLogoStyle" value={sidebarLogoStyle} />
          <input type="hidden" name="sidebarLogoUrl" value={sidebarLogoUrl} />
          <input
            type="hidden"
            name="sidebarLogoDarkUrl"
            value={sidebarLogoDarkUrl}
          />

          <LogoUpload
            value={logoUrl || null}
            onChange={(url) => {
              shouldAutoSaveLogo.current = true;
              setLogoUrl(url ?? "");
            }}
            label={t("companyLogo")}
            description={t("companyLogoHelp")}
            disabled={!canEdit || savingProfile}
          />

          <div className="space-y-2">
            <Label htmlFor="ws-name">{t("companyName")}</Label>
            <Input
              id="ws-name"
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={!canEdit || savingProfile}
            />
          </div>

          {/* Reporting time zone */}
          <div className="space-y-2">
            <Label htmlFor="ws-timezone">{t("timeZone")}</Label>
            <Select
              value={timezone}
              onValueChange={setTimezone}
              disabled={!canEdit || savingProfile}
            >
              <SelectTrigger id="ws-timezone" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {timezoneOptions.map((zone) => (
                  <SelectItem key={zone} value={zone}>
                    {zone}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <input type="hidden" name="timezone" value={timezone} />
            <p className="text-xs text-muted-foreground">
              {t("timeZoneHelp")}
            </p>
          </div>

          {/* Sidebar logo */}
          <div className="space-y-3 border-t pt-6">
            <div className="space-y-1">
              <Label>{t("sidebarLogo")}</Label>
              <p className="text-xs text-muted-foreground">
                {t("sidebarLogoHelp")}
              </p>
            </div>
            <Segmented
              options={[
                { value: "bordered", label: t("iconAndName") },
                { value: "full", label: t("fullLogo") },
              ]}
              value={sidebarLogoStyle}
              onChange={setSidebarLogoStyle}
              disabled={!canEdit || savingProfile}
            />

            {sidebarLogoStyle === "full" ? (
              // Columns follow the card, not the screen: the card is half the
              // page on a wide screen and narrower than on a tablet.
              <div className="@container pt-1">
                <div className="grid gap-5 @lg:grid-cols-2">
                  <LogoUpload
                    shape="wide"
                    surface="light"
                    value={sidebarLogoUrl || null}
                    onChange={(url) => setSidebarLogoUrl(url ?? "")}
                    label={t("lightMode")}
                    hint={t("wideLogoHint")}
                    disabled={!canEdit || savingProfile}
                  />
                  <LogoUpload
                    shape="wide"
                    surface="dark"
                    value={sidebarLogoDarkUrl || null}
                    onChange={(url) => setSidebarLogoDarkUrl(url ?? "")}
                    label={t("darkMode")}
                    hint={t("darkLogoHint")}
                    disabled={!canEdit || savingProfile}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {canEdit ? (
            <FormFooter
              saveType="submit"
              dirty={identityDirty}
              saving={savingProfile}
              onDiscard={discardIdentity}
              className="static -mx-6 -mb-6 sm:-mx-8 sm:-mb-8"
            />
          ) : null}
        </form>
      </Card>

      {/* ── Brand & links ────────────────────────────────────────────── */}
      <Card className="gap-6 p-6 sm:p-8">
        <SectionHeader
          icon={PaletteIcon}
          title={t("brandTitle")}
          description={t.rich("brandDescription", {
            link: (chunks) => (
              <Link
                href="/dashboard/career-page"
                className="inline-flex items-center gap-0.5 font-medium text-near-ink underline-offset-2 hover:underline"
              >
                {chunks}
                <ArrowUpRightIcon className="size-3.5" />
              </Link>
            ),
          })}
        />

        <form action={brandingAction} className="space-y-6">
          <input type="hidden" name="heroImageUrl" value={heroImageUrl} />
          <input type="hidden" name="jobHeroImageUrl" value={jobHeroImageUrl} />
          <input
            type="hidden"
            name="portalHeroImageUrl"
            value={portalHeroImageUrl}
          />
          <input
            type="hidden"
            name="description"
            value={workspace.description ?? ""}
          />
          <input type="hidden" name="boardStyle" value={workspace.boardStyle} />
          <input type="hidden" name="logoStyle" value={workspace.logoStyle} />
          <input
            type="hidden"
            name="hideTryJobsBranding"
            value={hideTryJobsBranding ? "true" : "false"}
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ws-website">{t("website")}</Label>
              <Input
                id="ws-website"
                name="websiteUrl"
                type="url"
                value={websiteUrl}
                onChange={(event) => setWebsiteUrl(event.target.value)}
                placeholder="https://suaempresa.com.br"
                disabled={!canEdit || savingBranding}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="ws-color">{t("primaryColor")}</Label>
              <div className="flex items-center gap-2 rounded-lg border bg-card p-1 pr-3">
                <label
                  className="relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-md ring-1 ring-border"
                  style={{ backgroundColor: previewColor }}
                  aria-label={t("pickPrimaryColor")}
                >
                  <input
                    type="color"
                    value={previewColor}
                    onChange={(event) => setPrimaryColor(event.target.value)}
                    disabled={!canEdit || savingBranding}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>
                <Input
                  id="ws-color"
                  name="primaryColor"
                  value={primaryColor}
                  onChange={(event) => setPrimaryColor(event.target.value)}
                  className="h-8 border-0 bg-transparent px-0 font-mono uppercase shadow-none focus-visible:ring-0"
                  disabled={!canEdit || savingBranding}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="ws-tagline">{t("tagline")}</Label>
            <Input
              id="ws-tagline"
              name="tagline"
              value={tagline}
              onChange={(event) => setTagline(event.target.value)}
              placeholder={t("taglinePlaceholder")}
              maxLength={120}
              disabled={!canEdit || savingBranding}
            />
            <p className="text-xs text-muted-foreground">
              {t("taglineHelp")}
            </p>
          </div>

          <div className="space-y-2">
            <Label>{t("defaultBanner")}</Label>
            <FileDropzone
              value={heroImageUrl || null}
              onChange={(url) => setHeroImageUrl(url ?? "")}
              aspect="banner"
              disabled={!canEdit}
              hint={t("defaultBannerHint")}
            />
          </div>

          <div className="space-y-2">
            <Label>{t("jobBanner")}</Label>
            <FileDropzone
              value={jobHeroImageUrl || null}
              onChange={(url) => setJobHeroImageUrl(url ?? "")}
              aspect="banner"
              disabled={!canEdit}
              hint={t("jobBannerHint")}
            />
            <p className="text-xs text-muted-foreground">
              {t("jobBannerHelp")}
            </p>
          </div>

          <div className="space-y-2">
            <Label>{t("portalBanner")}</Label>
            <FileDropzone
              value={portalHeroImageUrl || null}
              onChange={(url) => setPortalHeroImageUrl(url ?? "")}
              aspect="portrait"
              disabled={!canEdit}
              hint={t("portalBannerHint")}
            />
            <p className="text-xs text-muted-foreground">
              {t("portalBannerHelp")}
            </p>
          </div>

          <SettingRow
            htmlFor="branding-hide-tryjobs"
            descriptionId="branding-hide-tryjobs-desc"
            className="rounded-[var(--radius-inner)] border border-hairline px-4 py-3"
            title={t("hideTryJobsTitle")}
            description={t("hideTryJobsDescription")}
            control={
              <Switch
                id="branding-hide-tryjobs"
                aria-describedby="branding-hide-tryjobs-desc"
                checked={hideTryJobsBranding}
                onCheckedChange={setHideTryJobsBranding}
                disabled={!canEdit || savingBranding}
              />
            }
          />

          {canEdit ? (
            <FormFooter
              saveType="submit"
              dirty={brandDirty}
              saving={savingBranding}
              onDiscard={discardBrand}
              className="static -mx-6 -mb-6 sm:-mx-8 sm:-mb-8"
            />
          ) : null}
        </form>
      </Card>
    </div>
  );
}
