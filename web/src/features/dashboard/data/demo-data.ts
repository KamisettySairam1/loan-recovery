import type { FollowUpSummary, PortfolioMetric, CollectionProgress } from "../types";
import type { LoanAccount } from "../../loan-accounts/types";

export const portfolioMetrics: PortfolioMetric[] = [
  { label: "Outstanding balance", value: "$284,320", change: "+4.8%", tone: "mint", icon: "$" },
  { label: "Active accounts", value: "1,248", change: "+12 this week", tone: "blue", icon: "↗" },
  { label: "Recovered this month", value: "$38,450", change: "+8.2%", tone: "peach", icon: "✓" },
];

export const collectionProgress: CollectionProgress = {
  collected: 38450,
  goal: 50000,
};

export const followUpSummary: FollowUpSummary = {
  overduePayments: 12,
  promisesDue: 4,
  uncontactedAccounts: 2,
};

export const sampleLoanAccounts: LoanAccount[] = [
  {
    borrower: "Olivia Martin",
    reference: "LN-2048",
    dueDate: "2026-12-19",
    amountDue: 2450,
    status: "overdue",
  },
  {
    borrower: "James Rodriguez",
    reference: "LN-2047",
    dueDate: "2026-12-18",
    amountDue: 1200,
    status: "in-progress",
  },
  {
    borrower: "Sophia Chen",
    reference: "LN-2046",
    dueDate: "2026-12-18",
    amountDue: 3800,
    status: "promise-to-pay",
  },
  {
    borrower: "Noah Williams",
    reference: "LN-2045",
    dueDate: "2026-12-17",
    amountDue: 950,
    status: "overdue",
  },
];
