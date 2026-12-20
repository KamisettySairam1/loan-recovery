import type { LifecycleRecord } from "../../shared/lifecycle";

export type TransactionKind =
  | "income"
  | "expense"
  | "transfer"
  | "lent"
  | "borrowed"
  | "repayment"
  | "savings";

export type TransactionRecord = LifecycleRecord & {
  id: string;
  kind: TransactionKind;
  amount: string;
  currency: string;
  category: string;
  description: string;
  transaction_date: string;
  created_at: string;
};

export type TransactionInput = {
  kind: TransactionKind;
  amount: string;
  category: string;
  description: string;
  transaction_date: string;
};

export type FinanceAccountRecord = LifecycleRecord & {
  id: string;
  name: string;
  account_type: "cash" | "bank" | "savings" | "other";
  balance: string;
  currency: string;
  created_at: string;
};

export type FinanceAccountInput = {
  name: string;
  account_type: FinanceAccountRecord["account_type"];
  balance: string;
};
