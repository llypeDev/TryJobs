"use client";

import { useTranslations } from "next-intl";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SecretInput } from "@/components/ui/secret-input";

export type PandapeCredentialValues = { clientId: string; clientSecret: string };

/** Pandapé's client id and secret, kept by the caller in memory only. */
export function PandapeCredentials({
  value,
  onChange,
}: {
  value: PandapeCredentialValues;
  onChange: (value: PandapeCredentialValues) => void;
}) {
  const t = useTranslations("features.pandape.import");
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="pandape-client-id">{t("clientId")}</Label>
        <Input
          id="pandape-client-id"
          value={value.clientId}
          autoComplete="off"
          onChange={(event) => onChange({ ...value, clientId: event.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pandape-client-secret">{t("clientSecret")}</Label>
        <SecretInput
          id="pandape-client-secret"
          value={value.clientSecret}
          onChange={(event) => onChange({ ...value, clientSecret: event.target.value })}
        />
      </div>
    </>
  );
}

export function hasPandapeCredentials(value: PandapeCredentialValues): boolean {
  return value.clientId.trim() !== "" && value.clientSecret.trim() !== "";
}
