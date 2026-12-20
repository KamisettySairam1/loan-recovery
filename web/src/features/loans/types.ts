import type { LifecycleRecord } from "../../shared/lifecycle";

export type LoanDirection = "lent" | "borrowed";
export type LoanStatus = "active" | "pending" | "settled" | "disputed";

export type LoanRecord = LifecycleRecord & {
  id: string;
  reference: string;
  counterparty_name: string;
  direction: LoanDirection;
  principal: string;
  outstanding: string;
  currency: string;
  due_date: string;
  status: LoanStatus;
  created_at: string;
};

export type LoanInput = {
  counterparty_name: string;
  direction: LoanDirection;
  principal: string;
  due_date: string;
};
