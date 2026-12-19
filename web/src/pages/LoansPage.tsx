import { useEffect, useState, type FormEvent } from "react";
import { DataTable } from "../components/ui/DataTable";
import { FormField, SelectField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import { PageStatus } from "../components/ui/PageStatus";
import { useSession } from "../app/SessionContext";
import { createLoan, listLoans } from "../features/loans/api";
import { loanColumns, loanDirectionOptions, loanPage } from "../features/loans/metadata";
import type { LoanDirection, LoanInput, LoanRecord } from "../features/loans/types";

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
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<LoanInput>(initialForm);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      setLoans(await listLoans(signal));
    } catch (requestError) {
      if (!signal?.aborted) setError(requestError instanceof Error ? requestError.message : "Loans could not be loaded.");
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
    setError(null);
    try {
      const createdLoan = await createLoan(form, csrfToken);
      setLoans((current) => [...current, createdLoan].sort(
        (first, second) => first.due_date.localeCompare(second.due_date),
      ));
      setForm(initialForm);
      setShowForm(false);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Loan could not be saved.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{loanPage.eyebrow}</p>
          <h1>{loanPage.title}</h1>
          <p className="welcome-copy">{loanPage.description}</p>
        </div>
        <button className="primary-button page-action" type="button" onClick={() => setShowForm((current) => !current)}>
          <span aria-hidden="true">+</span> {showForm ? "Close" : loanPage.createLabel}
        </button>
      </section>

      {error && !loading && <PageStatus loading={false} error={error} onRetry={() => void load()} />}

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
          <div><h2>Loan records</h2><p>{loans.length} recorded</p></div>
        </div>
        <PageStatus loading={loading} error={null} />
        {!loading && !error && (
          <DataTable
            columns={loanColumns}
            rows={loans}
            getRowKey={(loan) => loan.id}
            emptyTitle={loanPage.emptyTitle}
            emptyDescription={loanPage.emptyDescription}
          />
        )}
      </section>
    </>
  );
}
