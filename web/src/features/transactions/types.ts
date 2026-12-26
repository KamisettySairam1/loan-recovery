import type { LifecycleRecord } from "../../shared/lifecycle";

export type TransactionKind =
  | "income"
  | "expense"
  | "transfer"
  | "lent"
  | "borrowed"
  | "repayment"
  | "savings";

export type TransactionApprovalStatus =
  | "not_required"
  | "pending_approval"
  | "approved"
  | "rejected";

export type RecordFrequency = "one_time" | "daily" | "monthly" | "annually";

export type TransactionRecord = LifecycleRecord & {
  id: string;
  seq_id?: number;
  display_id?: string;
  kind: TransactionKind;
  amount: string;
  currency: string;
  category: string;
  description: string;
  frequency?: RecordFrequency;
  change_reason?: string;
  transaction_date: string;
  owner_username?: string;
  owner_display_name?: string;
  counterparty_username_display?: string | null;
  counterparty_name?: string | null;
  approval_status?: TransactionApprovalStatus;
  initiator_note?: string;
  decision_comment?: string;
  decided_by_username?: string | null;
  decided_at?: string | null;
  can_decide?: boolean;
  is_owner?: boolean;
  has_receipt?: boolean;
  receipt_filename?: string;
  created_at: string;
};

export type TransactionInput = {
  kind: TransactionKind;
  amount: string;
  category: string;
  description: string;
  frequency?: RecordFrequency;
  change_reason?: string;
  transaction_date: string;
  counterparty_username?: string;
  initiator_note?: string;
  receipt_image_data?: string;
  receipt_mime_input?: string;
  receipt_filename_input?: string;
  clear_receipt?: boolean;
};

export type CounterpartyOption = {
  username: string;
  display_name: string;
};

export type TransactionApprovalEvent = {
  id: string;
  actor_username: string;
  actor_display_name: string;
  action: "proposed" | "approved" | "rejected" | "commented";
  comment: string;
  created_at: string;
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
