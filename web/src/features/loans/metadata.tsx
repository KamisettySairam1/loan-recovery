import type { DataColumn } from "../../components/ui/DataTable";
import type { SelectOption } from "../../components/ui/FormField";
import { formatMoney } from "../../shared/formatters";
import type { LoanRecord } from "./types";

export const loanPage = {
  eyebrow: "YOUR COMMITMENTS",
  title: "Loans",
  description: "Keep track of money you have lent and borrowed.",
  createLabel: "Add loan",
  emptyTitle: "No loans recorded",
  emptyDescription: "Add a loan to keep its amount, due date and status in one place.",
  formTitle: "Add a loan",
  formDescription: "Record a loan between you and someone you know.",
  successMessage: "Loan record saved.",
};

export const loanDirectionOptions: SelectOption[] = [
  { value: "lent", label: "I lent money" },
  { value: "borrowed", label: "I borrowed money" },
];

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
    label: "Person",
    tooltip: "The other person involved in this personal loan record.",
    render: (loan) => <strong>{loan.counterparty_name}</strong>,
  },
  {
    key: "direction",
    label: "Direction",
    render: (loan) => loan.direction === "lent" ? "Money lent" : "Money borrowed",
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
    render: (loan) => <strong>{formatMoney(loan.outstanding, loan.currency)}</strong>,
    align: "right",
  },
  {
    key: "due",
    label: "Due date",
    render: (loan) => loan.due_date,
    priority: "secondary",
  },
  {
    key: "status",
    label: "Status",
    render: (loan) => <span className={`status-pill status-${loan.status}`}>{loan.status}</span>,
  },
];
