export type FinanceCategory =
  | "salary"
  | "business"
  | "freelance"
  | "daily-spending"
  | "housing"
  | "transport"
  | "food"
  | "health"
  | "education"
  | "savings"
  | "other";

export type FinanceTransactionKind =
  | "income"
  | "expense"
  | "transfer"
  | "lent"
  | "borrowed"
  | "repayment"
  | "savings";

export type FinanceTransaction = {
  id: string;
  kind: FinanceTransactionKind;
  amountPaise: number;
  category: FinanceCategory;
  description: string;
  transactionDate: string;
  createdAt: string;
};

export type FinanceAccount = {
  id: string;
  name: string;
  balancePaise: number;
};

export type FinancialSnapshot = {
  incomePaise: number;
  expensePaise: number;
  balancePaise: number;
  lentPaise: number;
  borrowedPaise: number;
  savingsPaise: number;
};
