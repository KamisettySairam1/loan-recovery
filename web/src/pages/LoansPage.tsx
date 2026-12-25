import { useEffect, useState, type FormEvent } from "react";
import { DataTable } from "../components/ui/DataTable";
import { FormField, SelectField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import {
  LifecycleFilterControls,
  LifecycleRowActions,
} from "../components/ui/LifecycleControls";
import { PageStatus } from "../components/ui/PageStatus";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { useConfirmDialog } from "../components/ui/ConfirmDialogService";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import { SendNotificationModal } from "../features/communications/SendNotificationModal";
import { formatMoney } from "../shared/formatters";
import { createLoan, deleteLoan, listLoans, updateLoan } from "../features/loans/api";
import { loanColumns, loanDirectionOptions, loanPage } from "../features/loans/metadata";
import type { LoanDirection, LoanInput, LoanRecord } from "../features/loans/types";
import {
  filterLifecycleRecords,
  replaceVersion,
  type LifecycleFilters,
  type LifecyclePatch,
} from "../shared/lifecycle";

const initialForm: LoanInput = {
  counterparty_name: "",
  direction: "lent",
  principal: "",
  due_date: "",
};

const formMetadata = {
  nameLabel: "Person",
  nameHelp: "Enter the other person's name as you know it.",
  directionLabel: "Direction",
  directionHelp: "Choose whether you lent or borrowed the amount.",
  principalLabel: "Principal amount",
  principalHelp: "The original principal in rupees.",
  dateLabel: "Due date",
  dateHelp: "When the principal is due to be repaid.",
  amountPattern: "^\\d+(\\.\\d{1,2})?$",
};

export function LoansPage() {
  const { csrfToken } = useSession();
  const { getMeta, isEnabled } = useFeatureConfig();
  const meta = getMeta("loans");
  const emailWhatsappEnabled = isEnabled("email_whatsapp");
  const { showAlert } = useCustomAlert();
  const { confirm } = useConfirmDialog();
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<LoanInput>(initialForm);
  const [filters, setFilters] = useState<LifecycleFilters>({
    active: "active",
    current: "current",
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notifyLoan, setNotifyLoan] = useState<LoanRecord | null>(null);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setLoadError(null);
    try {
      setLoans(await listLoans(signal));
    } catch (requestError) {
      if (!signal?.aborted) setLoadError(requestError instanceof Error ? requestError.message : "Loans could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const createdLoan = await createLoan(form, csrfToken);
      setLoans((current) => [...current, createdLoan].sort(
        (first, second) => first.due_date.localeCompare(second.due_date),
      ));
      setForm(initialForm);
      setShowForm(false);
      showAlert("Loan added successfully.");
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Loan could not be saved.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleLifecycle(loan: LoanRecord, patch: LifecyclePatch) {
    setUpdatingId(loan.id);
    try {
      const updated = await updateLoan(loan.id, patch, csrfToken);
      setLoans((current) => replaceVersion(current, loan, updated));
      showAlert("Loan status updated successfully.");
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Loan status could not be updated.", "error");
    } finally {
      setUpdatingId(null);
    }
  }

  async function removeLoan(loan: LoanRecord) {
    const confirmed = await confirm({
      title: "Delete loan record?",
      message: `Remove the loan with ${loan.counterparty_name} from your active records?`,
      confirmLabel: "Delete loan",
    });
    if (!confirmed) return;
    setDeletingId(loan.id);
    try {
      await deleteLoan(loan.id, csrfToken);
      setLoans((current) => current.filter((item) => item.id !== loan.id));
      showAlert("Loan deleted successfully.");
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Loan could not be removed.", "error");
    } finally {
      setDeletingId(null);
    }
  }

  const visibleLoans = filterLifecycleRecords(loans, filters);

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || loanPage.eyebrow)}</p>
          <h1>{String(meta.title || loanPage.title)}</h1>
          <p className="welcome-copy">{String(meta.subtitle || meta.description || loanPage.description)}</p>
        </div>
        {!showForm && (
          <button className="primary-button page-action" type="button" onClick={() => setShowForm(true)}>
            <span aria-hidden="true">+</span> {String(meta.create_label || loanPage.createLabel)}
          </button>
        )}
      </section>

      {loadError && !loading && <PageStatus loading={false} error={loadError} onRetry={() => void load()} />}

      {showForm && (
        <FormPanel
          title={loanPage.formTitle}
          description={loanPage.formDescription}
          submitLabel={loanPage.createLabel}
          submitting={submitting}
          onSubmit={submit}
          onCancel={() => setShowForm(false)}
        >
          <FormField
            id="loan-person"
            label={formMetadata.nameLabel}
            tooltip={formMetadata.nameHelp}
            value={form.counterparty_name}
            maxLength={120}
            onChange={(event) => setForm((current) => ({ ...current, counterparty_name: event.target.value }))}
            required
          />
          <SelectField
            id="loan-direction"
            label={formMetadata.directionLabel}
            tooltip={formMetadata.directionHelp}
            options={loanDirectionOptions}
            value={form.direction}
            onChange={(direction) => setForm((current) => ({ ...current, direction: direction as LoanDirection }))}
            required
          />
          <FormField
            id="loan-principal"
            label={formMetadata.principalLabel}
            tooltip={formMetadata.principalHelp}
            type="text"
            inputMode="decimal"
            pattern={formMetadata.amountPattern}
            placeholder="0.00"
            value={form.principal}
            onChange={(event) => setForm((current) => ({ ...current, principal: event.target.value }))}
            required
          />
          <FormField
            id="loan-due-date"
            label={formMetadata.dateLabel}
            tooltip={formMetadata.dateHelp}
            type="date"
            value={form.due_date}
            onChange={(event) => setForm((current) => ({ ...current, due_date: event.target.value }))}
            required
          />
        </FormPanel>
      )}

      <section className="panel data-panel">
        <div className="panel-heading data-panel-heading">
          <div><h2>Loan records</h2><p>{visibleLoans.length} of {loans.length} recorded</p></div>
        </div>
        <LifecycleFilterControls filters={filters} onChange={setFilters} />
        <PageStatus loading={loading} error={null} />
        {!loading && !loadError && (
          <DataTable
            columns={loanColumns}
            rows={visibleLoans}
            getRowKey={(loan) => loan.id}
            emptyTitle={loanPage.emptyTitle}
            emptyDescription={loanPage.emptyDescription}
            actions={{
              label: "Actions",
              render: (loan) => (
                <div className="row-actions">
                  {emailWhatsappEnabled && (
                    <button
                      className="row-action-button"
                      type="button"
                      onClick={() => setNotifyLoan(loan)}
                    >
                      Remind
                    </button>
                  )}
                  <LifecycleRowActions
                    record={loan}
                    disabled={updatingId !== null || deletingId !== null}
                    onToggle={(patch) => void toggleLifecycle(loan, patch)}
                  />
                  {loan.is_latest_version &&
                    (loan.is_current || !loan.is_active) && <button
                    className="row-action-button delete"
                    type="button"
                    onClick={() => void removeLoan(loan)}
                    disabled={updatingId !== null || deletingId !== null}
                    aria-label={`Remove loan with ${loan.counterparty_name}`}
                  >
                    {deletingId === loan.id ? "Removing…" : "Remove"}
                  </button>}
                </div>
              ),
            }}
          />
        )}
      </section>

      <SendNotificationModal
        open={notifyLoan !== null}
        onClose={() => setNotifyLoan(null)}
        entityType="loan"
        entityId={notifyLoan?.id ?? ""}
        defaultSubject={notifyLoan ? `DhanSetu Loan Reminder (${notifyLoan.reference})` : ""}
        defaultMessage={
          notifyLoan
            ? `Hello ${notifyLoan.counterparty_name}, this is a gentle reminder regarding loan ${notifyLoan.reference} for ${formatMoney(notifyLoan.outstanding, notifyLoan.currency)} due on ${notifyLoan.due_date}.`
            : ""
        }
      />
    </>
  );
}
