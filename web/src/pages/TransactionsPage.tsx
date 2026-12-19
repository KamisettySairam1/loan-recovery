import { useEffect, useState, type FormEvent } from "react";
import { DataTable } from "../components/ui/DataTable";
import { FormField, SelectField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import { PageStatus } from "../components/ui/PageStatus";
import { useSession } from "../app/SessionContext";
import { createTransaction, listTransactions } from "../features/transactions/api";
import {
  transactionCategoryOptions,
  transactionColumns,
  transactionKindOptions,
  transactionPage,
} from "../features/transactions/metadata";
import type { TransactionInput, TransactionKind, TransactionRecord } from "../features/transactions/types";

const initialForm: TransactionInput = {
  kind: "expense",
  amount: "",
  category: "daily-spending",
  description: "",
  transaction_date: new Date().toISOString().slice(0, 10),
};

const formMetadata = {
  kindLabel: "Type",
  kindHelp: "Choose how this transaction affects your financial totals.",
  amountLabel: "Amount",
  amountHelp: "Enter the amount in rupees.",
  categoryLabel: "Category",
  descriptionLabel: "Description",
  descriptionHelp: "Add a short note that helps you recognize this record.",
  dateLabel: "Date",
  dateHelp: "The date the financial activity took place.",
  amountPattern: "^\\d+(\\.\\d{1,2})?$",
  amountPlaceholder: "0.00",
};

export function TransactionsPage() {
  const { csrfToken } = useSession();
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<TransactionInput>(initialForm);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      setTransactions(await listTransactions(signal));
    } catch (requestError) {
      if (!signal?.aborted) {
        setError(requestError instanceof Error ? requestError.message : "Transactions could not be loaded.");
      }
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
      const created = await createTransaction(form, csrfToken);
      setTransactions((current) => [created, ...current]);
      setForm({ ...initialForm, transaction_date: new Date().toISOString().slice(0, 10) });
      setShowForm(false);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Transaction could not be saved.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{transactionPage.eyebrow}</p>
          <h1>{transactionPage.title}</h1>
          <p className="welcome-copy">{transactionPage.description}</p>
        </div>
        <button className="primary-button page-action" type="button" onClick={() => setShowForm((current) => !current)}>
          <span aria-hidden="true">+</span> {showForm ? "Close" : transactionPage.createLabel}
        </button>
      </section>

      {error && !loading && <PageStatus loading={false} error={error} onRetry={() => void load()} />}

      {showForm && (
        <FormPanel
          title={transactionPage.formTitle}
          description={transactionPage.formDescription}
          submitLabel={transactionPage.createLabel}
          submitting={submitting}
          onSubmit={submit}
          onCancel={() => setShowForm(false)}
        >
          <SelectField
            id="transaction-kind"
            label={formMetadata.kindLabel}
            tooltip={formMetadata.kindHelp}
            options={transactionKindOptions}
            value={form.kind}
            onChange={(kind) => setForm((current) => ({ ...current, kind: kind as TransactionKind }))}
            required
          />
          <FormField
            id="transaction-amount"
            label={formMetadata.amountLabel}
            tooltip={formMetadata.amountHelp}
            type="text"
            inputMode="decimal"
            pattern={formMetadata.amountPattern}
            placeholder={formMetadata.amountPlaceholder}
            value={form.amount}
            onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))}
            required
          />
          <SelectField
            id="transaction-category"
            label={formMetadata.categoryLabel}
            options={transactionCategoryOptions}
            value={form.category}
            onChange={(category) => setForm((current) => ({ ...current, category }))}
            required
          />
          <FormField
            id="transaction-description"
            label={formMetadata.descriptionLabel}
            tooltip={formMetadata.descriptionHelp}
            value={form.description}
            maxLength={240}
            onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            required
          />
          <FormField
            id="transaction-date"
            label={formMetadata.dateLabel}
            tooltip={formMetadata.dateHelp}
            type="date"
            value={form.transaction_date}
            onChange={(event) => setForm((current) => ({ ...current, transaction_date: event.target.value }))}
            required
          />
        </FormPanel>
      )}

      <section className="panel data-panel">
        <div className="panel-heading data-panel-heading">
          <div><h2>All transactions</h2><p>{transactions.length} recorded</p></div>
        </div>
        <PageStatus loading={loading} error={null} />
        {!loading && !error && (
          <DataTable
            columns={transactionColumns}
            rows={transactions}
            getRowKey={(transaction) => transaction.id}
            emptyTitle={transactionPage.emptyTitle}
            emptyDescription={transactionPage.emptyDescription}
          />
        )}
      </section>
    </>
  );
}
