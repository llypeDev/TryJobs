import { Button, Hr, Section, Text } from "react-email";

import { emailTranslator } from "../i18n";
import { TryJobsLayout } from "./TryJobsLayout";
import { EmailFallbackLink } from "./EmailFallbackLink";

export type PortalSignupEmailProps = {
  /** Only known when the address already belongs to a candidate. */
  candidateName?: string;
  confirmUrl: string;
  locale?: string | null;
};

export function portalSignupSubject(locale?: string | null) {
  return emailTranslator(locale)("portalSignup.subject");
}

/** Confirms the address of someone creating a candidate portal account. */
export function PortalSignupEmail({ candidateName, confirmUrl, locale }: PortalSignupEmailProps) {
  const t = emailTranslator(locale);
  return (
    <TryJobsLayout preview={t("portalSignup.preview")} locale={locale}>
      <Text className="text-[40px] leading-[1.05] tracking-[-1px] font-inter text-fg m-0 mb-3.5 font-medium">
        {t("portalSignup.heading")}
      </Text>
      {candidateName ? (
        <Text className="text-[14px] leading-[1.5] font-inter text-fg-2 m-0 mb-4">{t("common.greeting", { name: candidateName })}</Text>
      ) : null}
      <Text className="text-[14px] leading-[1.5] font-inter text-fg-2 m-0 mb-4">
        {t("portalSignup.body")}
      </Text>
      <Section className="mt-3">
        <Button
          href={confirmUrl}
          className="bg-brand text-[14px] leading-[1.5] font-inter text-fg-inverted inline-block border-none px-4 py-2.5 text-center box-border no-underline"
        >
          {t("portalSignup.button")}
        </Button>
        <EmailFallbackLink url={confirmUrl} locale={locale} />
      </Section>
      <Hr className="border-stroke border-t my-7" />
      <Text className="text-[13px] leading-[1.5] tracking-[-0.039px] font-inter text-fg-3 m-0">
        {t("portalSignup.notice")}
      </Text>
    </TryJobsLayout>
  );
}

PortalSignupEmail.PreviewProps = {
  confirmUrl: "https://app.tryjobs.dev/portal/signup?token=abc123",
} satisfies PortalSignupEmailProps;
