"use client";

import { useId, useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { JobTemplateOption } from "@/features/job-templates/shared";
import { TemplateChoice, useTemplateChoice } from "@/features/job-templates/TemplateChoice";
import { toast } from "@/lib/notification-island/toast";

import {
  cancelRequisitionAction,
  createJobFromRequisitionAction,
  decideRequisitionAction,
  reassignRequisitionApprovalAction,
  submitRequisitionAction,
  withdrawRequisitionApprovalAction,
  type RequisitionActionState,
} from "./actions";
import type { RequisitionFormValues, RequisitionTemplate } from "./form-values";
import { RequisitionFormDialog } from "./RequisitionFormDialog";
import type { RequisitionUnitField } from "./service";

type Person = { userId: string; name: string };
type ActionDialog =
  | "edit"
  | "submit"
  | "reassign"
  | "approve"
  | "reject"
  | "withdraw"
  | "cancel"
  | "createJob"
  | null;

/** Everything a viewer may do with one requisition, decided on the server. */
export type RequisitionActionFlags = {
  canEdit: boolean;
  canSubmit: boolean;
  canWithdraw: boolean;
  canReassign: boolean;
  canDecide: boolean;
  canCancel: boolean;
  canCreateJob: boolean;
};

export function RequisitionActions({
  requisitionId,
  flags,
  approvers,
  hiringManagers,
  departments,
  unitField,
  formValues,
  jobTemplateId,
  formTemplate,
  templates,
}: {
  requisitionId: string;
  flags: RequisitionActionFlags;
  approvers: Array<Person & { email: string }>;
  hiringManagers: Person[];
  departments: string[];
  unitField: RequisitionUnitField | null;
  formValues: RequisitionFormValues;
  /** The template the requisition started from: the job is offered the same one. */
  jobTemplateId: string | null;
  /** That template as the edit form uses it. */
  formTemplate: RequisitionTemplate | null;
  /** The templates the edit form offers. */
  templates: JobTemplateOption[];
}) {
  const t = useTranslations("features.requisitions.actions");
  const router = useRouter();
  const ids = useId();
  const [dialog, setDialog] = useState<ActionDialog>(null);
  const [approverId, setApproverId] = useState("");
  const [comment, setComment] = useState("");
  const [busy, startTransition] = useTransition();
  const template = useTemplateChoice({
    title: formValues.title,
    department: formValues.department,
    templateId: jobTemplateId,
  });

  function close() {
    setDialog(null);
    setApproverId("");
    setComment("");
  }

  function run(action: () => Promise<RequisitionActionState>, success: string, after?: (result: RequisitionActionState) => void) {
    startTransition(async () => {
      const result = await action();
      if (!result.success) {
        toast.error(result.error ?? t("failed"));
        return;
      }
      toast.success(success);
      close();
      if (after) after(result);
      else router.refresh();
    });
  }

  function createJob(templateId: string | null) {
    run(() => createJobFromRequisitionAction(requisitionId, templateId), t("jobCreated"), (result) => {
      if (result.jobId) router.push(`/dashboard/jobs/${result.jobId}/edit` as Route);
    });
  }

  const anything = Object.values(flags).some(Boolean);
  if (!anything) return null;

  const approverPicker = (
    <div className="space-y-1.5">
      <Label htmlFor={`${ids}-approver`}>{t("approver")}</Label>
      <Select value={approverId} onValueChange={setApproverId}>
        <SelectTrigger id={`${ids}-approver`}>
          <SelectValue placeholder={t("chooseApprover")} />
        </SelectTrigger>
        <SelectContent>
          {approvers.map((person) => (
            <SelectItem key={person.userId} value={person.userId}>
              {person.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {approvers.length === 0 ? <p className="text-xs text-soft-ink">{t("noApprovers")}</p> : null}
    </div>
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      {flags.canCreateJob ? (
        <Button
          disabled={busy || template.loading}
          onClick={() =>
            // With no template to choose from, there is nothing to ask.
            template.load((options) => (options.length > 0 ? setDialog("createJob") : createJob(null)))
          }
        >
          {t("createJob")}
        </Button>
      ) : null}
      {flags.canDecide ? (
        <>
          <Button disabled={busy} onClick={() => setDialog("approve")}>
            {t("approve")}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => setDialog("reject")}>
            {t("reject")}
          </Button>
        </>
      ) : null}
      {flags.canSubmit ? (
        <Button disabled={busy} onClick={() => setDialog("submit")}>
          {t("submit")}
        </Button>
      ) : null}
      {flags.canEdit ? (
        <Button variant="outline" disabled={busy} onClick={() => setDialog("edit")}>
          {t("edit")}
        </Button>
      ) : null}
      {flags.canReassign ? (
        <Button variant="outline" disabled={busy} onClick={() => setDialog("reassign")}>
          {t("reassign")}
        </Button>
      ) : null}
      {flags.canWithdraw ? (
        <Button variant="outline" disabled={busy} onClick={() => setDialog("withdraw")}>
          {t("withdraw")}
        </Button>
      ) : null}
      {flags.canCancel ? (
        <Button variant="ghost" disabled={busy} onClick={() => setDialog("cancel")}>
          {t("cancelRequisition")}
        </Button>
      ) : null}

      {dialog === "edit" ? (
        <RequisitionFormDialog
          open
          onOpenChange={(open) => (open ? null : close())}
          requisitionId={requisitionId}
          initial={formValues}
          initialTemplate={formTemplate}
          templates={templates}
          hiringManagers={hiringManagers}
          departments={departments}
          unitField={unitField}
        />
      ) : null}

      <Dialog open={dialog === "createJob"} onOpenChange={(open) => (open ? null : close())}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{t("createJobTitle")}</DialogTitle>
            <DialogDescription>{t("createJobDescription")}</DialogDescription>
          </DialogHeader>
          <TemplateChoice choice={template} disabled={busy} />
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>
              {t("back")}
            </Button>
            <Button disabled={busy} onClick={() => createJob(template.selectedId)}>
              {t("createJob")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "submit" || dialog === "reassign"} onOpenChange={(open) => (open ? null : close())}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{dialog === "reassign" ? t("reassignTitle") : t("submitTitle")}</DialogTitle>
            <DialogDescription>{dialog === "reassign" ? t("reassignDescription") : t("submitDescription")}</DialogDescription>
          </DialogHeader>
          {approverPicker}
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>
              {t("back")}
            </Button>
            <Button
              disabled={busy || !approverId}
              onClick={() =>
                dialog === "reassign"
                  ? run(() => reassignRequisitionApprovalAction(requisitionId, approverId), t("reassigned"))
                  : run(() => submitRequisitionAction(requisitionId, approverId), t("submitted"))
              }
            >
              {dialog === "reassign" ? t("reassign") : t("submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "approve" || dialog === "reject"} onOpenChange={(open) => (open ? null : close())}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{dialog === "reject" ? t("rejectTitle") : t("approveTitle")}</DialogTitle>
            <DialogDescription>{dialog === "reject" ? t("rejectDescription") : t("approveDescription")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-comment`}>{dialog === "reject" ? t("commentRequired") : t("commentOptional")}</Label>
            <Textarea
              id={`${ids}-comment`}
              rows={3}
              maxLength={2000}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>
              {t("back")}
            </Button>
            <Button
              variant={dialog === "reject" ? "destructive" : "default"}
              disabled={busy || (dialog === "reject" && !comment.trim())}
              onClick={() =>
                run(
                  () =>
                    decideRequisitionAction(requisitionId, {
                      decision: dialog === "reject" ? "rejected" : "approved",
                      comment: comment.trim() || undefined,
                    }),
                  dialog === "reject" ? t("rejected") : t("approved"),
                )
              }
            >
              {dialog === "reject" ? t("reject") : t("approve")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "withdraw" || dialog === "cancel"} onOpenChange={(open) => (open ? null : close())}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{dialog === "cancel" ? t("cancelTitle") : t("withdrawTitle")}</DialogTitle>
            <DialogDescription>{dialog === "cancel" ? t("cancelDescription") : t("withdrawDescription")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>
              {t("back")}
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                dialog === "cancel"
                  ? run(() => cancelRequisitionAction(requisitionId), t("cancelled"))
                  : run(() => withdrawRequisitionApprovalAction(requisitionId), t("withdrawn"))
              }
            >
              {dialog === "cancel" ? t("cancelRequisition") : t("withdraw")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
