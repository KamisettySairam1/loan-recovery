import { useEffect, useRef, useState, type FormEvent } from "react";
import { DataTable } from "../components/ui/DataTable";
import { FormField, SelectField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import {
  LifecycleFilterControls,
  LifecycleRowActions,
} from "../components/ui/LifecycleControls";
import { PageStatus } from "../components/ui/PageStatus";
import { useSession } from "../app/SessionContext";
import {
  createTransaction,
  deleteTransaction,
  listTransactions,
  updateTransaction,
} from "../features/transactions/api";
import {
  transactionCategoryOptions,
  transactionColumns,
  transactionKindOptions,
  transactionPage,
} from "../features/transactions/metadata";
import type { TransactionInput, TransactionKind, TransactionRecord } from "../features/transactions/types";
import {
  filterLifecycleRecords,
  replaceVersion,
  type LifecycleFilters,
  type LifecyclePatch,
} from "../shared/lifecycle";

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

function sortTransactions(records: TransactionRecord[]): TransactionRecord[] {
  return [...records].sort(
    (left, right) =>
      right.transaction_date.localeCompare(left.transaction_date) ||
      right.created_at.localeCompare(left.created_at),
  );
}

export function TransactionsPage() {
  const { csrfToken } = useSession();
  const formPanelRef = useRef<HTMLDivElement>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<TransactionRecord | null>(null);
  const [form, setForm] = useState<TransactionInput>(initialForm);
  const [filters, setFilters] = useState<LifecycleFilters>({
    active: "active",
    current: "current",
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setLoadError(null);
    try {
      setTransactions(sortTransactions(await listTransactions(signal)));
    } catch (requestError) {
      if (!signal?.aborted) {
        setLoadError(requestError instanceof Error ? requestError.message : "Transactions could not be loaded.");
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

  useEffect(() => {
    if (showForm) formPanelRef.current?.scrollIntoView({ block: "start" });
  }, [showForm, editingTransaction]);

  function resetForm() {
    setForm({ ...initialForm, transaction_date: new Date().toISOString().slice(0, 10) });
  }

  function closeForm() {
    setShowForm(false);
    setEditingTransaction(null);
    resetForm();
    setActionError(null);
  }

  function toggleForm() {
    if (showForm) {
      closeForm();
      return;
    }
    setEditingTransaction(null);
    resetForm();
    setActionError(null);
    setSuccessMessage(null);
    setShowForm(true);
  }

  function beginEdit(transaction: TransactionRecord) {
    setEditingTransaction(transaction);
    setForm({
      kind: transaction.kind,
      amount: transaction.amount,
      category: transaction.category,
      description: transaction.description,
      transaction_date: transaction.transaction_date,
    });
    setActionError(null);
    setSuccessMessage(null);
    setShowForm(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setActionError(null);
    setSuccessMessage(null);
    try {
      const saved = editingTransaction
        ? await updateTransaction(editingTransaction.id, form, csrfToken)
        : await createTransaction(form, csrfToken);
      setTransactions((current) =>
        sortTransactions(
          editingTransaction
            ? replaceVersion(current, editingTransaction, saved)
            : [...current, saved],
        ),
      );
      setSuccessMessage(
        editingTransaction ? transactionPage.updatedMessage : transactionPage.successMessage,
      );
      closeForm();
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Transaction could not be saved.");
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(transaction: TransactionRecord) {
    if (!window.confirm(transactionPage.deleteConfirmation(transaction.description))) return;
    setDeletingId(transaction.id);
    setActionError(null);
    setSuccessMessage(null);
    try {
      await deleteTransaction(transaction.id, csrfToken);
      setTransactions((current) =>
        current.filter((item) => item.id !== transaction.id),
      );
      if (editingTransaction?.id === transaction.id) closeForm();
      setSuccessMessage(transactionPage.deletedMessage);
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Transaction could not be deleted.");
    } finally {
      setDeletingId(null);
    }
  }

  async function toggleLifecycle(
    transaction: TransactionRecord,
    patch: LifecyclePatch,
  ) {
    setUpdatingId(transaction.id);
    setActionError(null);
    setSuccessMessage(null);
    try {
      const saved = await updateTransaction(transaction.id, patch, csrfToken);
      setTransactions((current) => replaceVersion(current, transaction, saved));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "The transaction status could not be updated.",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  const visibleTransactions = filterLifecycleRecords(transactions, filters);

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{transactionPage.eyebrow}</p>
          <h1>{transactionPage.title}</h1>
          <p className="welcome-copy">{transactionPage.description}</p>
        </div>
        <button className="primary-button page-action" type="button" onClick={toggleForm}>
          <span aria-hidden="true">{showForm ? "×" : "+"}</span>
          {showForm ? transactionPage.closeLabel : transactionPage.createLabel}
        </button>
      </section>

      {loadError && !loading && <PageStatus loading={false} error={loadError} onRetry={() => void load()} />}
      {actionError && <p className="inline-alert" role="alert">{actionError}</p>}
      {successMessage && <p className="success-message" role="status" aria-live="polite">{successMessage}</p>}

      {showForm && (
        <div className="transaction-form-anchor" ref={formPanelRef}>
          <FormPanel
            title={editingTransaction ? transactionPage.editFormTitle : transactionPage.formTitle}
            description={editingTransaction ? transactionPage.editFormDescription : transactionPage.formDescription}
            submitLabel={editingTransaction ? transactionPage.saveChangesLabel : transactionPage.createLabel}
            submitting={submitting}
            onSubmit={submit}
            onCancel={closeForm}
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
        </div>
      )}

      <section className="panel data-panel">
        <div className="panel-heading data-panel-heading">
          <div><h2>All transactions</h2><p>{visibleTransactions.length} of {transactions.length} recorded</p></div>
        </div>
        <LifecycleFilterControls filters={filters} onChange={setFilters} />
        <PageStatus loading={loading} error={null} />
        {!loading && !loadError && (
          <DataTable
            columns={transactionColumns}
            rows={visibleTransactions}
            getRowKey={(transaction) => transaction.id}
            emptyTitle={transactionPage.emptyTitle}
            emptyDescription={transactionPage.emptyDescription}
            actions={{
              label: transactionPage.actionsColumnLabel,
              render: (transaction) => (
                <div className="row-actions">
                  <LifecycleRowActions
                    record={transaction}
                    disabled={updatingId !== null || deletingId !== null}
                    onToggle={(patch) => void toggleLifecycle(transaction, patch)}
                  />
                  {transaction.is_active && transaction.is_current && (
                    <button
                      className="row-action-button"
                      type="button"
                      aria-label={`${transactionPage.editActionLabel} ${transaction.description}`}
                      onClick={() => beginEdit(transaction)}
                      disabled={deletingId !== null || updatingId !== null}
                    >
                      {transactionPage.editActionLabel}
                    </button>
                  )}
                  {transaction.is_latest_version &&
                    (transaction.is_current || !transaction.is_active) && (
                    <button
                      className="row-action-button delete"
                      type="button"
                      aria-label={`${transactionPage.deleteActionLabel} ${transaction.description}`}
                      onClick={() => void remove(transaction)}
                      disabled={deletingId !== null || updatingId !== null}
                    >
                      {deletingId === transaction.id ? "Deleting…" : transactionPage.deleteActionLabel}
                    </button>
                  )}
                </div>
              ),
            }}
          />
        )}
      </section>
    </>
  );
}
