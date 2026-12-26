import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useModalScrollLock } from "../components/ui/useModalScrollLock";
import { ActionIconButton } from "../components/ui/ActionIcon";
import { DataTable } from "../components/ui/DataTable";
import { ExportButtons } from "../components/ui/ExportButtons";
import { RowActionMenu, type RowMenuAction } from "../components/ui/RowActionMenu";
import { ComboField, FormField, MoneyField, SelectField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import { LifecycleFilterControls } from "../components/ui/LifecycleControls";
import { PageStatus } from "../components/ui/PageStatus";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { useConfirmDialog } from "../components/ui/ConfirmDialogService";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import {
  createTransaction,
  decideTransaction,
  deleteTransaction,
  getTransactionReceipt,
  listTransactions,
  updateTransaction,
} from "../features/transactions/api";
import { formatMoney } from "../shared/formatters";
import {
  transactionCategoryOptions,
  transactionChangeReasonSuggestions,
  transactionColumns,
  transactionFrequencyOptions,
  transactionKindOptions,
  transactionPage,
} from "../features/transactions/metadata";
import type {
  RecordFrequency,
  TransactionInput,
  TransactionKind,
  TransactionRecord,
} from "../features/transactions/types";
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
  frequency: "one_time",
  change_reason: "",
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
  const [receiptPreview, setReceiptPreview] = useState<{
    title: string;
    dataUrl: string;
    filename: string;
  } | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);
  const [receiptDraftPreview, setReceiptDraftPreview] = useState<string | null>(null);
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
    setReceiptDraftPreview(null);
    resetForm();
  }

  async function handlePickReceipt(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      showAlert("Please choose a JPEG, PNG, or WebP receipt image.", "warning");
      event.target.value = "";
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      showAlert("Receipt image must be smaller than 2.5 MB.", "warning");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setReceiptDraftPreview(dataUrl);
      setForm((current) => ({
        ...current,
        receipt_image_data: dataUrl,
        receipt_mime_input: file.type,
        receipt_filename_input: file.name.slice(0, 160),
        clear_receipt: false,
      }));
      showAlert("Receipt image ready — click Save to encrypt & attach it.", "success");
    };
    reader.readAsDataURL(file);
  }

  async function handleOpenReceipt(tx: TransactionRecord) {
    setLoadingReceiptId(tx.id);
    try {
      const res = await getTransactionReceipt(tx.id);
      if (!res.has_receipt || !res.data_url) {
        showAlert("No receipt photo attached to this transaction.", "warning");
        return;
      }
      setReceiptPreview({
        title: `${tx.description} (${formatMoney(tx.amount, tx.currency)})`,
        dataUrl: res.data_url,
        filename: res.filename || "receipt",
      });
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Could not load receipt image.",
        "error",
      );
    } finally {
      setLoadingReceiptId(null);
    }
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
      frequency: transaction.frequency ?? "one_time",
      change_reason: "",
      transaction_date: transaction.transaction_date,
    });
    setShowForm(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editingTransaction) {
      const unchanged =
        !form.receipt_image_data &&
        !form.clear_receipt &&
        form.kind === editingTransaction.kind &&
        Number(form.amount) === Number(editingTransaction.amount) &&
        form.category.trim() === editingTransaction.category.trim() &&
        form.description.trim() === editingTransaction.description.trim() &&
        (form.frequency ?? "one_time") === (editingTransaction.frequency ?? "one_time") &&
        form.transaction_date === editingTransaction.transaction_date;
      if (unchanged) {
        showAlert("No changes to save. Update a field before saving.", "warning");
        return;
      }
      if (!(form.change_reason ?? "").trim()) {
        showAlert("Please add a reason explaining why you are editing this transaction.", "warning");
        return;
      }
    }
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
            <MoneyField
              id="transaction-amount"
              label={formMetadata.amountLabel}
              tooltip={formMetadata.amountHelp}
              placeholder={formMetadata.amountPlaceholder}
              value={form.amount}
              onValueChange={(amount) => setForm((current) => ({ ...current, amount }))}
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
            <SelectField
              id="transaction-frequency"
              label="Frequency"
              tooltip="Specify whether this is one-time, daily, monthly, or annual."
              options={transactionFrequencyOptions}
              value={form.frequency ?? "one_time"}
              onChange={(frequency) =>
                setForm((current) => ({ ...current, frequency: frequency as RecordFrequency }))
              }
              required
            />
            {editingTransaction && (
              <div style={{ gridColumn: "1 / -1" }}>
                <ComboField
                  id="transaction-change-reason"
                  label="Reason for change (required)"
                  tooltip="Saved in the audit trail so every edit has clear context."
                  suggestions={transactionChangeReasonSuggestions}
                  value={form.change_reason ?? ""}
                  maxLength={240}
                  placeholder="Pick a preset or enter why you are updating this transaction…"
                  onChange={(change_reason) =>
                    setForm((current) => ({ ...current, change_reason }))
                  }
                  required
                />
                {editingTransaction.approval_status === "approved" && (
                  <p className="password-guidance" style={{ marginTop: 6 }}>
                    This shared transaction was previously approved. Editing it will notify the other party and request re-confirmation.
                  </p>
                )}
              </div>
            )}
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
            <div className="tx-receipt-picker" style={{ gridColumn: "1 / -1" }}>
              <label className="form-field-label" htmlFor="tx-receipt-input">
                Receipt / bill photo (optional, encrypted)
              </label>
              <div className="tx-receipt-picker-row">
                <input
                  id="tx-receipt-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handlePickReceipt(e)}
                />
                {(receiptDraftPreview || (editingTransaction?.has_receipt && !form.clear_receipt)) && (
                  <button
                    className="secondary-button"
                    type="button"
                    style={{ minHeight: 30, fontSize: 11 }}
                    onClick={() => {
                      setReceiptDraftPreview(null);
                      setForm((curr) => ({
                        ...curr,
                        receipt_image_data: "",
                        clear_receipt: true,
                      }));
                    }}
                  >
                    Remove photo
                  </button>
                )}
              </div>
              {receiptDraftPreview && (
                <img
                  className="tx-receipt-thumb"
                  src={receiptDraftPreview}
                  alt="Receipt preview"
                />
              )}
              <span className="password-guidance" style={{ marginTop: 2 }}>
                Stored encrypted in DhanSetu (max 2.5 MB, JPEG/PNG/WebP) — safe across restarts and ready for future cloud storage.
              </span>
            </div>
          </FormPanel>
        </div>
      )}

      <section className="panel data-panel">
        <div className="panel-heading data-panel-heading">
          <div><h2>All transactions</h2><p>{visibleTransactions.length} of {transactions.length} recorded</p></div>
          <ExportButtons
            filename="dhansetu-transactions"
            title="Transactions Ledger"
            columns={[
              { header: "Date", value: (t) => t.transaction_date },
              { header: "Ref", value: (t) => t.display_id || t.id.slice(0, 8) },
              { header: "Type", value: (t) => t.kind },
              { header: "Category", value: (t) => t.category },
              { header: "Description", value: (t) => t.description },
              { header: "Frequency", value: (t) => t.frequency || "one_time" },
              { header: "Amount", value: (t) => formatMoney(t.amount, t.currency) },
              { header: "Status", value: (t) => t.approval_status || "not_required" },
            ]}
            rows={visibleTransactions}
          />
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
              render: (transaction) => {
                const isBusy = updatingId !== null || deletingId !== null;
                const canToggle =
                  transaction.is_latest_version &&
                  !(transaction.is_active && !transaction.is_current);
                const canDelete =
                  transaction.is_latest_version &&
                  (transaction.is_current || !transaction.is_active);
                const menuItems: RowMenuAction[] = [];
                if (transaction.has_receipt) {
                  menuItems.push({
                    key: "receipt",
                    label: loadingReceiptId === transaction.id ? "Opening…" : "View receipt",
                    icon: "calendar",
                    tone: "primary",
                    disabled: isBusy || loadingReceiptId !== null,
                    onClick: () => void handleOpenReceipt(transaction),
                  });
                }
                if (transaction.is_owner !== false && canToggle) {
                  menuItems.push({
                    key: "toggle",
                    label: transaction.is_active ? "Disable" : "Enable",
                    icon: transaction.is_active ? "pause" : "play",
                    tone: transaction.is_active ? "default" : "success",
                    disabled: isBusy,
                    onClick: () =>
                      void toggleLifecycle(transaction, { is_active: !transaction.is_active }),
                  });
                }
                if (transaction.is_owner !== false && canDelete) {
                  menuItems.push({
                    key: "delete",
                    label: deletingId === transaction.id ? "Deleting…" : "Delete",
                    icon: "trash",
                    tone: "danger",
                    dividerBefore: menuItems.length > 0,
                    disabled: isBusy,
                    onClick: () => void remove(transaction),
                  });
                }
                return (
                  <div className="row-actions">
                    {transaction.can_decide && (
                      <>
                        <ActionIconButton
                          icon="check"
                          tooltip="Approve"
                          tone="success"
                          onClick={() => {
                            setDecisionTarget({ tx: transaction, decision: "approved" });
                            setDecisionComment("");
                          }}
                        />
                        <ActionIconButton
                          icon="x"
                          tooltip="Reject"
                          tone="danger"
                          onClick={() => {
                            setDecisionTarget({ tx: transaction, decision: "rejected" });
                            setDecisionComment("");
                          }}
                        />
                      </>
                    )}
                    {transaction.is_owner !== false &&
                      transaction.is_active &&
                      transaction.is_current && (
                        <ActionIconButton
                          icon="pencil"
                          tooltip="Edit"
                          ariaLabel={`${transactionPage.editActionLabel} ${transaction.description}`}
                          onClick={() => beginEdit(transaction)}
                          disabled={isBusy}
                        />
                      )}
                    <RowActionMenu
                      items={menuItems}
                      ariaLabel={`More actions for ${transaction.description}`}
                    />
                  </div>
                );
              },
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
      {receiptPreview && (
        <div
          className="ds-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Transaction receipt photo"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiptPreview(null);
          }}
        >
          <div className="ds-modal" style={{ maxWidth: 640 }}>
            <div className="ds-modal-header">
              <h2>Receipt — {receiptPreview.filename}</h2>
              <button
                className="icon-close-button"
                type="button"
                onClick={() => setReceiptPreview(null)}
                aria-label="Close receipt viewer"
              >
                ×
              </button>
            </div>
            <div className="ds-modal-body" style={{ textAlign: "center" }}>
              <p className="approval-meta" style={{ marginBottom: 10 }}>{receiptPreview.title}</p>
              <img
                src={receiptPreview.dataUrl}
                alt={`Receipt for ${receiptPreview.title}`}
                style={{ maxWidth: "100%", maxHeight: "65vh", borderRadius: 10, border: "1px solid #d5e0ee" }}
              />
            </div>
            <div className="ds-modal-footer">
              <a
                className="secondary-button"
                href={receiptPreview.dataUrl}
                download={receiptPreview.filename}
              >
                ↓ Download
              </a>
              <button
                className="primary-button"
                type="button"
                onClick={() => setReceiptPreview(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
