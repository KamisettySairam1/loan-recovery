import type { FinanceAccount, FinanceTransaction } from "./types";

export const demoAccounts: FinanceAccount[] = [
  { id: "cash", name: "Cash", balancePaise: 4500000 },
  { id: "bank", name: "Primary bank", balancePaise: 8750000 },
];

export const demoTransactions: FinanceTransaction[] = [
  {
    id: "demo-income-salary",
    kind: "income",
    amountPaise: 3000000,
    category: "salary",
    description: "Monthly salary",
    transactionDate: "2026-12-01",
    createdAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "demo-expense-food",
    kind: "expense",
    amountPaise: 340000,
    category: "food",
    description: "Groceries and dining",
    transactionDate: "2026-12-10",
    createdAt: "2026-12-10T18:30:00Z",
  },
  {
    id: "demo-expense-housing",
    kind: "expense",
    amountPaise: 800000,
    category: "housing",
    description: "House rent",
    transactionDate: "2026-12-03",
    createdAt: "2026-12-03T08:30:00Z",
  },
  {
    id: "demo-lent",
    kind: "lent",
    amountPaise: 800000,
    category: "other",
    description: "Personal loan receivable",
    transactionDate: "2026-12-08",
    createdAt: "2026-12-08T11:00:00Z",
  },
];
