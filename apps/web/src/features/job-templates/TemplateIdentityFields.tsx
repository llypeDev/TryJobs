"use client";

import { useTranslations } from "next-intl";

import { FieldBox, fieldBoxControlClassName } from "@/components/ui/field-box";
import { Input } from "@/components/ui/input";

import { MAX_ROLE_CODE, MAX_TEMPLATE_NAME } from "./shared";

/** What identifies a template in the library, posted with the job form's own fields. */
export function TemplateIdentityFields({
  name,
  roleCode,
  title,
}: {
  name: string;
  roleCode: string | null;
  /** The job title as typed: the template takes it when its own name is left empty. */
  title: string;
}) {
  const t = useTranslations("jobs.templates.form");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FieldBox label={t("name")} htmlFor="templateName" hint={t("nameHint")}>
        <Input
          id="templateName"
          name="templateName"
          defaultValue={name}
          maxLength={MAX_TEMPLATE_NAME}
          placeholder={title.trim() || t("namePlaceholder")}
          className={fieldBoxControlClassName}
        />
      </FieldBox>
      <FieldBox label={t("roleCode")} htmlFor="templateRoleCode" hint={t("roleCodeHint")}>
        <Input
          id="templateRoleCode"
          name="templateRoleCode"
          defaultValue={roleCode ?? ""}
          maxLength={MAX_ROLE_CODE}
          className={fieldBoxControlClassName}
        />
      </FieldBox>
    </div>
  );
}
