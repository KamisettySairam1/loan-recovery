import type { DataColumn } from "../../components/ui/DataTable";
import type { SelectOption } from "../../components/ui/FormField";
import type { TransactionRecord } from "./types";
import { formatMoney, formatOptionLabel } from "../../shared/formatters";

export const transactionPage = {
  eyebrow: "MONEY IN AND OUT",
  title: "Transactions",
  description: "Review and record income, spending, transfers and repayments.",
  createLabel: "Add transaction",
  closeLabel: "Close",
  emptyTitle: "No transactions yet",
  emptyDescription: "Your financial activity will appear here when you add a record.",
  formTitle: "Add a transaction",
  formDescription: "Record a financial activity in your account.",
  successMessage: "Transaction added successfully.",
  editFormTitle: "Edit transaction",
  editFormDescription: "Update the details for this financial activity.",
  saveChangesLabel: "Save changes",
  editActionLabel: "Edit",
  deleteActionLabel: "Delete",
  actionsColumnLabel: "Actions",
  updatedMessage: "Transaction updated successfully.",
  deletedMessage: "Transaction deleted successfully.",
  deleteConfirmation: (description: string) =>
    `Delete "${description}"? This will remove it from your active records and cannot be undone.`,
};

export const transactionKindOptions: SelectOption[] = [
  { value: "income", label: "Income" },
  { value: "expense", label: "Expense" },
  { value: "transfer", label: "Transfer" },
  { value: "lent", label: "Money lent" },
  { value: "borrowed", label: "Money borrowed" },
  { value: "repayment", label: "Repayment" },
  { value: "savings", label: "Savings" },
];

export const transactionCategoryOptions: SelectOption[] = [
  { value: "salary", label: "Salary" },
  { value: "business", label: "Business" },
  { value: "freelance", label: "Freelance" },
  { value: "daily-spending", label: "Daily spending" },
  { value: "housing", label: "Housing" },
  { value: "transport", label: "Transport" },
  { value: "food", label: "Food" },
  { value: "health", label: "Health" },
  { value: "education", label: "Education" },
  { value: "savings", label: "Savings" },
  { value: "other", label: "Other" },
];

export const transactionFrequencyOptions: SelectOption[] = [
  { value: "one_time", label: "One-time" },
  { value: "daily", label: "Daily" },
  { value: "monthly", label: "Monthly" },
  { value: "annually", label: "Annually" },
];

export const transactionChangeReasonSuggestions: SelectOption[] = [
  { value: "Amount correction", label: "Amount correction" },
  { value: "Wrong type or category selected", label: "Wrong type or category selected" },
  { value: "Date or frequency update", label: "Date or frequency update" },
  { value: "Description typo fix", label: "Description typo fix" },
  { value: "Updated after bank statement check", label: "Updated after bank statement check" },
];

const frequencyLabels: Record<string, string> = {
  one_time: "One-time",
  daily: "Daily",
  monthly: "Monthly",
  annually: "Annually",
};

const approvalLabel: Record<string, string> = {
  not_required: "Self-recorded",
  pending_approval: "Pending approval",
  approved: "Approved",
  rejected: "Rejected",
};

export const transactionColumns: DataColumn<TransactionRecord>[] = [
  {
    key: "description",
    label: "Description",
    tooltip: "A short note to help you recognize this record.",
    render: (transaction) => (
      <>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {transaction.display_id && (
            <span className="display-id-pill">{transaction.display_id}</span>
          )}
          <strong>{transaction.description}</strong>
        </div>
        {transaction.counterparty_name && (
          <span className="tx-counterparty-line">
            {transaction.is_owner === false
              ? `From ${transaction.owner_display_name ?? transaction.owner_username}`
              : `With ${transaction.counterparty_name}`}
          </span>
        )}
        {transaction.decision_comment && (
          <span className="tx-counterparty-line">
            Comment: “{transaction.decision_comment}”
          </span>
        )}
        {transaction.change_reason && (
          <span className="tx-counterparty-line">
            Last edit reason: {transaction.change_reason}
          </span>
        )}
      </>
    ),
  },
  {
    key: "kind",
    label: "Type",
    tooltip: "Transactions are classified separately to keep financial totals accurate.",
    render: (transaction) => transactionKindOptions.find((option) => option.value === transaction.kind)?.label ?? transaction.kind,
    priority: "secondary",
  },
  {
    key: "frequency",
    label: "Frequency",
    tooltip: "One-time, daily, monthly, or annual schedule.",
    render: (transaction) => frequencyLabels[transaction.frequency ?? "one_time"] ?? "One-time",
    priority: "secondary",
  },
  {
    key: "category",
    label: "Category",
    render: (transaction) => formatOptionLabel(transaction.category, transactionCategoryOptions),
    priority: "secondary",
  },
  {
    key: "approval",
    label: "Confirmation",
    tooltip: "Two-party transactions must be approved or rejected in-app by the counterparty before counting in totals.",
    render: (transaction) => {
      const status = transaction.approval_status ?? "not_required";
      return (
        <span className={`status-pill status-${status}`}>
          {approvalLabel[status] ?? status}
        </span>
      );
    },
    priority: "secondary",
  },
  {
    key: "date",
    label: "Date",
    render: (transaction) => <span style={{ whiteSpace: "nowrap" }}>{transaction.transaction_date}</span>,
  },
  {
    key: "amount",
    label: "Amount",
    tooltip: "Amount and currency recorded for this transaction.",
    render: (transaction) => {
      const toneClass =
        transaction.kind === "income" || transaction.kind === "savings" || transaction.kind === "repayment"
          ? "amount-safe"
          : transaction.kind === "expense" || transaction.kind === "borrowed"
            ? "amount-danger"
            : "";
      return (
        <strong className={toneClass}>
          {formatMoney(transaction.amount, transaction.currency)}
        </strong>
      );
    },
    align: "right",
  },
];
