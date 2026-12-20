import type { DataColumn } from "../../components/ui/DataTable";
import type { SelectOption } from "../../components/ui/FormField";
import type { TransactionRecord } from "./types";
import { formatMoney } from "../../shared/formatters";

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

export const transactionColumns: DataColumn<TransactionRecord>[] = [
  {
    key: "description",
    label: "Description",
    tooltip: "A short note to help you recognize this record.",
    render: (transaction) => <strong>{transaction.description}</strong>,
  },
  {
    key: "kind",
    label: "Type",
    tooltip: "Transactions are classified separately to keep financial totals accurate.",
    render: (transaction) => transactionKindOptions.find((option) => option.value === transaction.kind)?.label ?? transaction.kind,
    priority: "secondary",
  },
  {
    key: "category",
    label: "Category",
    render: (transaction) => transactionCategoryOptions.find((option) => option.value === transaction.category)?.label ?? transaction.category,
    priority: "secondary",
  },
  {
    key: "date",
    label: "Date",
    render: (transaction) => transaction.transaction_date,
  },
  {
    key: "amount",
    label: "Amount",
    tooltip: "Amount and currency recorded for this transaction.",
    render: (transaction) => (
      <strong>{formatMoney(transaction.amount, transaction.currency)}</strong>
    ),
    align: "right",
  },
];
