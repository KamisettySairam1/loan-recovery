import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useModalScrollLock } from "../components/ui/useModalScrollLock";
import { DataTable } from "../components/ui/DataTable";
import { ComboField, FormField, SelectField } from "../components/ui/FormField";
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
import {
  createTransaction,
  decideTransaction,
  deleteTransaction,
  listTransactions,
  updateTransaction,
} from "../features/transactions/api";
import { formatMoney } from "../shared/formatters";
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
  counterparty_username: "",
  initiator_note: "",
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
  const { getMeta, isEnabled } = useFeatureConfig();
  const meta = getMeta("transactions");
  const approvalsEnabled = isEnabled("two_party_approvals");
  const { showAlert } = useCustomAlert();
  const { confirm } = useConfirmDialog();
  const formPanelRef = useRef<HTMLDivElement>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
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
  const [decisionTarget, setDecisionTarget] = useState<{
    tx: TransactionRecord;
    decision: "approved" | "rejected";
  } | null>(null);
  const [decisionComment, setDecisionComment] = useState("");
  const [deciding, setDeciding] = useState(false);

  const closeDecisionModal = useCallback(() => setDecisionTarget(null), []);
  useModalScrollLock(decisionTarget !== null, closeDecisionModal);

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
  }

  function toggleForm() {
    if (showForm) {
      closeForm();
      return;
    }
    setEditingTransaction(null);
    resetForm();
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
    setShowForm(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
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
      showAlert(
        editingTransaction ? transactionPage.updatedMessage : transactionPage.successMessage,
      );
      closeForm();
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Transaction could not be saved.",
        "error",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(transaction: TransactionRecord) {
    const confirmed = await confirm({
      title: "Delete transaction?",
      message: transactionPage.deleteConfirmation(transaction.description),
      confirmLabel: "Delete transaction",
    });
    if (!confirmed) return;
    setDeletingId(transaction.id);
    try {
      await deleteTransaction(transaction.id, csrfToken);
      setTransactions((current) =>
        current.filter((item) => item.id !== transaction.id),
      );
      if (editingTransaction?.id === transaction.id) closeForm();
      showAlert(transactionPage.deletedMessage);
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Transaction could not be deleted.",
        "error",
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function toggleLifecycle(
    transaction: TransactionRecord,
    patch: LifecyclePatch,
  ) {
    setUpdatingId(transaction.id);
    try {
      const saved = await updateTransaction(transaction.id, patch, csrfToken);
      setTransactions((current) => replaceVersion(current, transaction, saved));
      showAlert("Transaction status updated successfully.");
    } catch (requestError) {
      showAlert(
        requestError instanceof Error
          ? requestError.message
          : "The transaction status could not be updated.",
        "error",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  async function submitDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decisionTarget) return;
    setDeciding(true);
    try {
      const updated = await decideTransaction(
        decisionTarget.tx.id,
        { decision: decisionTarget.decision, comment: decisionComment.trim() },
        csrfToken,
      );
      setTransactions((current) =>
        sortTransactions(replaceVersion(current, decisionTarget.tx, updated)),
      );
      showAlert(
        decisionTarget.decision === "approved"
          ? "Transaction approved and recorded for both parties."
          : "Transaction rejected with your comment.",
      );
      setDecisionTarget(null);
      setDecisionComment("");
    } catch (requestError) {
      showAlert(
        requestError instanceof Error
          ? requestError.message
          : "Could not submit your decision.",
        "error",
      );
    } finally {
      setDeciding(false);
    }
  }

  const visibleTransactions = filterLifecycleRecords(transactions, filters);
  const pendingIncoming = transactions.filter(
    (item) => item.can_decide && item.is_active && item.is_current && !item.is_deleted,
  );

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || transactionPage.eyebrow)}</p>
          <h1>{String(meta.title || transactionPage.title)}</h1>
          <p className="welcome-copy">{String(meta.subtitle || meta.description || transactionPage.description)}</p>
        </div>
        {!showForm && (
          <button className="primary-button page-action" type="button" onClick={toggleForm}>
            <span aria-hidden="true">+</span>
            {String(meta.create_label || transactionPage.createLabel)}
          </button>
        )}
      </section>

      {approvalsEnabled && pendingIncoming.length > 0 && (
        <section className="panel approval-inbox" aria-label="Pending transaction approvals">
          <div className="panel-heading data-panel-heading">
            <div>
              <h2>Pending approvals ({pendingIncoming.length})</h2>
              <p>Another member recorded a shared transaction with you. Confirm or reject it inside DhanSetu with comments.</p>
            </div>
          </div>
          <div className="approval-cards">
            {pendingIncoming.map((tx) => (
              <article className="approval-card" key={tx.id}>
                <div className="approval-card-header">
                  <strong>{tx.description}</strong>
                  <strong>{formatMoney(tx.amount, tx.currency)}</strong>
                </div>
                <p className="approval-meta">
                  From <strong>{tx.owner_display_name ?? tx.owner_username}</strong> · {tx.kind} · {tx.transaction_date}
                </p>
                {tx.initiator_note && (
                  <p className="approval-note">Note: {tx.initiator_note}</p>
                )}
                <div className="approval-actions">
                  <button
                    className="primary-button"
                    type="button"
                    onClick={() => {
                      setDecisionTarget({ tx, decision: "approved" });
                      setDecisionComment("");
                    }}
                  >
                    Approve
                  </button>
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      setDecisionTarget({ tx, decision: "rejected" });
                      setDecisionComment("");
                    }}
                  >
                    Reject
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {loadError && !loading && <PageStatus loading={false} error={loadError} onRetry={() => void load()} />}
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
            <ComboField
              id="transaction-category"
              label={`${formMetadata.categoryLabel} (pick or type custom)`}
              suggestions={transactionCategoryOptions}
              value={form.category}
              maxLength={64}
              placeholder="e.g. food, rent, subscriptions, side-hustle…"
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
            {!editingTransaction && approvalsEnabled && (
              <>
                <FormField
                  id="transaction-counterparty"
                  label="Counterparty username (optional)"
                  tooltip="Enter another DhanSetu username to require mutual in-app approval with comments before counting in totals."
                  placeholder="e.g. aarav_sharma"
                  value={form.counterparty_username ?? ""}
                  maxLength={150}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, counterparty_username: event.target.value }))
                  }
                />
                <FormField
                  id="transaction-initiator-note"
                  label="Note for counterparty (encrypted)"
                  tooltip="Encrypted at rest; visible only to you and the counterparty."
                  placeholder="Optional proof or context note"
                  value={form.initiator_note ?? ""}
                  maxLength={500}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, initiator_note: event.target.value }))
                  }
                />
              </>
            )}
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
                  {transaction.can_decide && (
                    <>
                      <button
                        className="row-action-button"
                        type="button"
                        onClick={() => {
                          setDecisionTarget({ tx: transaction, decision: "approved" });
                          setDecisionComment("");
                        }}
                      >
                        Approve
                      </button>
                      <button
                        className="row-action-button delete"
                        type="button"
                        onClick={() => {
                          setDecisionTarget({ tx: transaction, decision: "rejected" });
                          setDecisionComment("");
                        }}
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {transaction.is_owner !== false && (
                    <>
                      <LifecycleRowActions
                        record={transaction}
                        disabled={updatingId !== null || deletingId !== null}
                        onToggle={(patch) => void toggleLifecycle(transaction, patch)}
                      />
                      {transaction.is_active &&
                        transaction.is_current &&
                        transaction.approval_status !== "approved" && (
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
                    </>
                  )}
                </div>
              ),
            }}
          />
        )}
      </section>

      {decisionTarget && (
        <div className="ds-modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm transaction decision">
          <div className="ds-modal">
            <div className="ds-modal-header">
              <h2>
                {decisionTarget.decision === "approved" ? "Approve transaction" : "Reject transaction"}
              </h2>
              <button
                className="icon-close-button"
                type="button"
                onClick={() => setDecisionTarget(null)}
                aria-label="Close dialog"
                title="Close"
              >
                ×
              </button>
            </div>
            <form className="ds-modal-form" onSubmit={(e) => void submitDecision(e)}>
              <div className="ds-modal-body">
                <p className="approval-meta">
                  <strong>{decisionTarget.tx.description}</strong> · {formatMoney(decisionTarget.tx.amount, decisionTarget.tx.currency)} from {decisionTarget.tx.owner_display_name ?? decisionTarget.tx.owner_username}
                </p>
                <div className="form-field">
                  <label className="form-field-label" htmlFor="tx-decision-comment">
                    Comment {decisionTarget.decision === "rejected" ? "(required)" : "(optional)"}
                  </label>
                  <textarea
                    id="tx-decision-comment"
                    value={decisionComment}
                    onChange={(e) => setDecisionComment(e.target.value)}
                    placeholder={
                      decisionTarget.decision === "approved"
                        ? "e.g. Received via UPI, confirmed."
                        : "Explain why this transaction is being rejected…"
                    }
                    maxLength={500}
                    required={decisionTarget.decision === "rejected"}
                  />
                </div>
                <p className="password-guidance">
                  Your comment is encrypted at rest and recorded in the immutable approval history.
                </p>
              </div>
              <div className="ds-modal-footer">
                <button className="secondary-button" type="button" onClick={() => setDecisionTarget(null)}>
                  Cancel
                </button>
                <button className="primary-button" type="submit" disabled={deciding}>
                  {deciding
                    ? "Submitting…"
                    : decisionTarget.decision === "approved"
                      ? "Confirm approval"
                      : "Confirm rejection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
