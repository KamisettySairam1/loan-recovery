import type { DataColumn } from "../../components/ui/DataTable";
import type { SelectOption } from "../../components/ui/FormField";
import { transactionCategoryOptions } from "../transactions/metadata";
import { formatMoney } from "../../shared/formatters";
import type {
  FinancialAsset,
  FinancialGoal,
  FinancialLiability,
  MonthlyBudget,
} from "./types";

export const personalFinancePage = {
  eyebrow: "YOUR FINANCIAL PICTURE",
  title: "My finance",
  description: "Track what you own, what you owe, monthly spending plans, and the goals you are working toward.",
  note: "Keep these records consistent with your accounts and loans to avoid counting the same balance twice.",
  createLabel: "Add record",
  editLabel: "Edit",
  deleteLabel: "Delete",
  actionsLabel: "Actions",
  saveLabel: "Save record",
  closeLabel: "Close",
  cancelLabel: "Cancel",
  deleteConfirmation: (name: string) =>
    `Remove "${name}" from your active finance records? This action will be retained in your financial history.`,
  savedMessage: "Record saved.",
  updatedMessage: "Record updated.",
  deletedMessage: "Record removed.",
};

export const financeSections = [
  { id: "assets", label: "Assets", description: "Things you own and their recorded value." },
  { id: "liabilities", label: "Liabilities", description: "Outstanding amounts you need to repay." },
  { id: "budgets", label: "Budgets", description: "Monthly spending limits by category." },
  { id: "goals", label: "Savings goals", description: "Track your progress toward personal targets." },
] as const;

export type FinanceSectionId = (typeof financeSections)[number]["id"];

export const assetTypeOptions: SelectOption[] = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank balance" },
  { value: "fixed_deposit", label: "Fixed deposit" },
  { value: "stocks", label: "Stocks" },
  { value: "mutual_funds", label: "Mutual funds" },
  { value: "gold", label: "Gold" },
  { value: "property", label: "Property" },
  { value: "other", label: "Other" },
];

export const liabilityTypeOptions: SelectOption[] = [
  { value: "home_loan", label: "Home loan" },
  { value: "personal_loan", label: "Personal loan" },
  { value: "credit_card", label: "Credit card" },
  { value: "borrowed", label: "Borrowed money" },
  { value: "other", label: "Other" },
];

export const goalStatusOptions: SelectOption[] = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "completed", label: "Completed" },
];

const assetTypeLabel = (value: string) =>
  assetTypeOptions.find((option) => option.value === value)?.label ?? value;
const liabilityTypeLabel = (value: string) =>
  liabilityTypeOptions.find((option) => option.value === value)?.label ?? value;
const categoryLabel = (value: string) =>
  transactionCategoryOptions.find((option) => option.value === value)?.label ?? value;

function formatMonth(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
  }).format(new Date(`${value.slice(0, 7)}-01T00:00:00`));
}

function amountInPaise(value: string): bigint {
  const parsed = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!parsed) return 0n;
  return BigInt(parsed[1]) * 100n + BigInt((parsed[2] ?? "").padEnd(2, "0"));
}

function goalProgress(goal: FinancialGoal): number {
  const target = amountInPaise(goal.target_amount);
  if (target === 0n) return 0;
  const percentage = (amountInPaise(goal.current_amount) * 100n) / target;
  return Number(percentage > 100n ? 100n : percentage);
}

function budgetProgress(budget: MonthlyBudget): number {
  const limit = amountInPaise(budget.limit_amount);
  if (limit === 0n) return 0;
  const percentage = (amountInPaise(budget.actual_spending) * 100n) / limit;
  return Number(percentage > 100n ? 100n : percentage);
}

export const assetColumns: DataColumn<FinancialAsset>[] = [
  { key: "name", label: "Asset", render: (row) => <strong>{row.name}</strong> },
  { key: "type", label: "Type", render: (row) => assetTypeLabel(row.asset_type), priority: "secondary" },
  { key: "date", label: "Value as of", render: (row) => row.as_of_date, priority: "secondary" },
  { key: "value", label: "Recorded value", render: (row) => <strong>{formatMoney(row.value, row.currency)}</strong>, align: "right" },
];

export const liabilityColumns: DataColumn<FinancialLiability>[] = [
  { key: "name", label: "Liability", render: (row) => <strong>{row.name}</strong> },
  { key: "type", label: "Type", render: (row) => liabilityTypeLabel(row.liability_type), priority: "secondary" },
  { key: "date", label: "Due date", render: (row) => row.due_date ?? "Not set", priority: "secondary" },
  { key: "amount", label: "Outstanding", render: (row) => <strong>{formatMoney(row.outstanding_amount, row.currency)}</strong>, align: "right" },
];

export const budgetColumns: DataColumn<MonthlyBudget>[] = [
  { key: "month", label: "Month", render: (row) => formatMonth(row.month) },
  { key: "category", label: "Category", render: (row) => <strong>{categoryLabel(row.category)}</strong> },
  {
    key: "spending",
    label: "Spent",
    render: (row) => {
      const progress = budgetProgress(row);
      const overBudget = amountInPaise(row.actual_spending) > amountInPaise(row.limit_amount);
      return (
        <div className={`budget-progress-cell${overBudget ? " over-budget" : ""}`}>
          <div className="budget-progress-track" role="progressbar" aria-label={`${categoryLabel(row.category)} budget used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <span style={{ width: `${progress}%` }} />
          </div>
          <span>{formatMoney(row.actual_spending)} spent</span>
        </div>
      );
    },
  },
  { key: "limit", label: "Monthly limit", render: (row) => <strong>{formatMoney(row.limit_amount)}</strong>, align: "right" },
];

export const goalColumns: DataColumn<FinancialGoal>[] = [
  { key: "name", label: "Goal", render: (row) => <strong>{row.name}</strong> },
  {
    key: "progress",
    label: "Progress",
    render: (row) => {
      const progress = goalProgress(row);
      return (
        <div className="goal-progress-cell">
          <div className="goal-progress-track" role="progressbar" aria-label={`${row.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <span style={{ width: `${progress}%` }} />
          </div>
          <span>{formatMoney(row.current_amount, row.currency)} of {formatMoney(row.target_amount, row.currency)}</span>
        </div>
      );
    },
  },
  { key: "status", label: "Status", render: (row) => goalStatusOptions.find((option) => option.value === row.status)?.label ?? row.status, priority: "secondary" },
  { key: "date", label: "Target date", render: (row) => row.target_date ?? "Not set", priority: "secondary" },
];

export const financeFormMetadata = {
  amountPattern: "^\\d+(\\.\\d{1,2})?$",
  amountPlaceholder: "0.00",
  nameLabel: "Name",
  assetTypeLabel: "Asset type",
  assetValueLabel: "Current value",
  assetDateLabel: "Value as of",
  liabilityTypeLabel: "Liability type",
  liabilityAmountLabel: "Outstanding amount",
  dueDateLabel: "Due date (optional)",
  descriptionLabel: "Notes (optional)",
  budgetMonthLabel: "Month",
  budgetCategoryLabel: "Expense category",
  budgetLimitLabel: "Monthly limit",
  goalTargetLabel: "Target amount",
  goalCurrentLabel: "Saved so far",
  goalDateLabel: "Target date (optional)",
  goalStatusLabel: "Status",
  assetValueTooltip: "Enter the value as of the selected date. Do not duplicate balances already tracked in accounts.",
  liabilityAmountTooltip: "Enter the remaining amount to repay. Do not duplicate a loan already listed in Loans.",
  budgetCategoryTooltip: "Use the same category on related transactions for accurate budget monitoring.",
  goalCurrentTooltip: "This value cannot be greater than the target amount.",
};

export const financeEmptyStates: Record<FinanceSectionId, { title: string; description: string }> = {
  assets: { title: "No assets recorded", description: "Add an asset to keep track of its current value." },
  liabilities: { title: "No liabilities recorded", description: "Add an outstanding obligation to track what you owe." },
  budgets: { title: "No budgets set", description: "Set a monthly category limit to plan your spending." },
  goals: { title: "No savings goals yet", description: "Create a goal and track your progress over time." },
};

