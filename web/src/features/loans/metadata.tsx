import type { DataColumn } from "../../components/ui/DataTable";
import type { SelectOption } from "../../components/ui/FormField";
import { formatMoney } from "../../shared/formatters";
import { formatTenureLabel, loanCategoryOptions } from "./loanCatalog";
import type { LoanRecord } from "./types";

export const loanPage = {
  eyebrow: "YOUR COMMITMENTS",
  title: "Loans",
  description: "Clearly separate loans you owe (banks, EMIs, borrowed) from money others owe you (lent).",
  createLabel: "Add loan",
  emptyTitle: "No loans recorded",
  emptyDescription: "Add a loan to keep its direction, frequency, due date and status in one place.",
  formTitle: "Add a loan",
  formDescription: "Pick carefully whether you borrowed (you owe) or lent (owed to you).",
  editFormTitle: "Edit loan",
  editFormDescription: "Update the loan details and tell us briefly why you are making this change.",
  successMessage: "Loan record saved.",
};

export const loanDirectionOptions: SelectOption[] = [
  { value: "borrowed", label: "I borrowed (I owe this)" },
  { value: "lent", label: "I lent (Owed to me)" },
];

export const loanFrequencyOptions: SelectOption[] = [
  { value: "monthly", label: "Monthly (EMI / recurring)" },
  { value: "annually", label: "Annually" },
  { value: "daily", label: "Daily" },
  { value: "one_time", label: "One-time" },
];

export const loanStatusOptions: SelectOption[] = [
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending confirmation" },
  { value: "settled", label: "Settled" },
  { value: "disputed", label: "Disputed" },
];

export const loanChangeReasonSuggestions: SelectOption[] = [
  { value: "Wrong direction selected (borrowed vs lent)", label: "Wrong direction selected (borrowed vs lent)" },
  { value: "Amount or outstanding balance correction", label: "Amount or outstanding balance correction" },
  { value: "Updated due date or repayment schedule", label: "Updated due date or repayment schedule" },
  { value: "Partial repayment recorded", label: "Partial repayment recorded" },
  { value: "Loan settled or closed", label: "Loan settled or closed" },
  { value: "Typo or lender/person name fix", label: "Typo or lender/person name fix" },
];

const frequencyLabel: Record<string, string> = {
  one_time: "One-time",
  daily: "Daily",
  monthly: "Monthly",
  annually: "Annually",
};

export const loanColumns: DataColumn<LoanRecord>[] = [
  {
    key: "reference",
    label: "Reference",
    tooltip: "A unique reference for this loan record.",
    render: (loan) => <span className="reference-cell">{loan.reference}</span>,
    priority: "secondary",
  },
  {
    key: "person",
    label: "Loan & Lender",
    tooltip: "Loan name, category, and bank or institution.",
    render: (loan) => {
      const catLabel =
        loanCategoryOptions.find((o) => o.value === loan.loan_category)?.label ?? "Loan";
      return (
        <>
          <strong>{loan.counterparty_name}</strong>
          <span className="tx-counterparty-line">
            {catLabel}
            {loan.lender_institution ? ` · ${loan.lender_institution}` : ""}
          </span>
          {loan.change_reason && (
            <span className="tx-counterparty-line">Last edit reason: {loan.change_reason}</span>
          )}
        </>
      );
    },
  },
  {
    key: "direction",
    label: "Direction",
    render: (loan) =>
      loan.direction === "lent" ? (
        <span className="health-badge health-safe">Owed to me (Lent)</span>
      ) : (
        <span className="health-badge health-danger">I owe (Borrowed)</span>
      ),
  },
  {
    key: "rate",
    label: "Rate & Type",
    tooltip: "Annual interest rate and whether it is Fixed, Floating, or Interest-free.",
    render: (loan) => {
      const rate = loan.loan_summary?.effective_annual_rate ?? (loan.annual_interest_rate ? Number(loan.annual_interest_rate) : null);
      const isEst = loan.loan_summary?.is_rate_estimated;
      const typeLabel =
        loan.interest_rate_type === "floating"
          ? "Floating"
          : loan.interest_rate_type === "interest_free"
            ? "0%"
            : "Fixed";
      return (
        <div style={{ display: "grid", gap: 2 }}>
          <span>
            <strong>{rate !== null ? `${rate}%` : "—"}</strong>{" "}
            <span className={`health-badge health-${loan.interest_rate_type === "floating" ? "warning" : loan.interest_rate_type === "interest_free" ? "safe" : "neutral"}`}>
              {typeLabel}
            </span>
          </span>
          {isEst && <span className="tx-counterparty-line">Indicative estimate</span>}
        </div>
      );
    },
    priority: "secondary",
  },
  {
    key: "frequency",
    label: "Repayment",
    render: (loan) => (
      <div style={{ display: "grid", gap: 2 }}>
        <span>{frequencyLabel[loan.frequency ?? "monthly"] ?? loan.frequency ?? "Monthly"}</span>
        {loan.has_monthly_repayment && loan.tenure_months ? (
          <span className="tx-counterparty-line">
            {loan.loan_summary?.estimated_emi
              ? `${formatMoney(String(loan.loan_summary.estimated_emi), loan.currency)}/mo · `
              : ""}
            {formatTenureLabel(loan.tenure_months)}
          </span>
        ) : null}
      </div>
    ),
    priority: "secondary",
  },
  {
    key: "principal",
    label: "Principal",
    render: (loan) => formatMoney(loan.principal, loan.currency),
    align: "right",
  },
  {
    key: "outstanding",
    label: "Outstanding",
    tooltip: "Remaining principal recorded as outstanding.",
    render: (loan) => (
      <strong className={loan.direction === "borrowed" ? "amount-danger" : "amount-safe"}>
        {formatMoney(loan.outstanding, loan.currency)}
      </strong>
    ),
    align: "right",
  },
  {
    key: "due",
    label: "Due date",
    render: (loan) => <span style={{ whiteSpace: "nowrap" }}>{loan.due_date}</span>,
    priority: "secondary",
  },
  {
    key: "status",
    label: "Status",
    render: (loan) => <span className={`status-pill status-${loan.status}`} style={{ whiteSpace: "nowrap" }}>{loan.status}</span>,
  },
];
