import { useTranslations } from "next-intl";
import { defaultCurrency } from "@tryjobs/config/regional-defaults";

import type { JobFormSeed } from "../form-values";
import { FieldBox, fieldBoxControlClassName, fieldBoxSelectTriggerClassName } from "@/components/ui/field-box";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { initialSalaryPeriod } from "@/lib/salary-period";

const currencies = ["BRL", "USD", "EUR", "GBP", "CLP", "MXN", "ARS", "COP"];

export function CompensationSection({ job }: { job?: JobFormSeed }) {
  const t = useTranslations("jobs.compensation");
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldBox label={t("salaryMin")} htmlFor="salaryMin">
          <Input
            id="salaryMin"
            name="salaryMin"
            type="number"
            min="0"
            defaultValue={job?.salaryMin ?? ""}
            className={fieldBoxControlClassName}
          />
        </FieldBox>
        <FieldBox label={t("salaryMax")} htmlFor="salaryMax">
          <Input
            id="salaryMax"
            name="salaryMax"
            type="number"
            min="0"
            defaultValue={job?.salaryMax ?? ""}
            className={fieldBoxControlClassName}
          />
        </FieldBox>
        <FieldBox label={t("currency")} htmlFor="currency">
          <Select name="currency" defaultValue={job?.currency ?? defaultCurrency}>
            <SelectTrigger id="currency" className={fieldBoxSelectTriggerClassName}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencies.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldBox>
        <FieldBox label={t("period")} htmlFor="salaryPeriod">
          <Select
            name="salaryPeriod"
            defaultValue={initialSalaryPeriod(job?.salaryPeriod, job?.salaryMin != null || job?.salaryMax != null)}
          >
            <SelectTrigger id="salaryPeriod" className={fieldBoxSelectTriggerClassName}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="monthly">{t("perMonth")}</SelectItem>
              <SelectItem value="annual">{t("perYear")}</SelectItem>
              <SelectItem value="hourly">{t("perHour")}</SelectItem>
            </SelectContent>
          </Select>
        </FieldBox>
      </div>
    </div>
  );
}
