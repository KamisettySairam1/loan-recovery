import { apiRequest, fetchAllPages } from "../../shared/api";
import type { LifecyclePatch } from "../../shared/lifecycle";
import type {
  CounterpartyOption,
  FinanceAccountInput,
  FinanceAccountRecord,
  TransactionApprovalEvent,
  TransactionInput,
  TransactionRecord,
} from "./types";

export async function listTransactions(
  signal?: AbortSignal,
): Promise<TransactionRecord[]> {
  return fetchAllPages<TransactionRecord>("/finance/transactions/", signal);
}

export function createTransaction(
  input: TransactionInput,
  csrfToken: string,
): Promise<TransactionRecord> {
  return apiRequest<TransactionRecord>("/finance/transactions/", {
    method: "POST",
    body: input,
    csrfToken,
  });
}

export function updateTransaction(
  id: string,
  input: Partial<TransactionInput & LifecyclePatch>,
  csrfToken: string,
): Promise<TransactionRecord> {
  return apiRequest<TransactionRecord>(`/finance/transactions/${id}/`, {
    method: "PATCH",
    body: input,
    csrfToken,
  });
}

export function updateAccount(
  id: string,
  input: Partial<FinanceAccountInput & LifecyclePatch>,
  csrfToken: string,
): Promise<FinanceAccountRecord> {
  return apiRequest<FinanceAccountRecord>(`/finance/accounts/${id}/`, {
    method: "PATCH",
    body: input,
    csrfToken,
  });
}

export function deleteTransaction(
  id: string,
  csrfToken: string,
): Promise<void> {
  return apiRequest<void>(`/finance/transactions/${id}/`, {
    method: "DELETE",
    csrfToken,
  });
}

export async function listAccounts(
  signal?: AbortSignal,
): Promise<FinanceAccountRecord[]> {
  return fetchAllPages<FinanceAccountRecord>("/finance/accounts/", signal);
}

export function createAccount(
  input: FinanceAccountInput,
  csrfToken: string,
): Promise<FinanceAccountRecord> {
  return apiRequest<FinanceAccountRecord>("/finance/accounts/", {
    method: "POST",
    body: input,
    csrfToken,
  });
}

export function decideTransaction(
  id: string,
  payload: { decision: "approved" | "rejected"; comment: string },
  csrfToken: string,
): Promise<TransactionRecord> {
  return apiRequest<TransactionRecord>(`/finance/transactions/${id}/decision/`, {
    method: "POST",
    body: payload,
    csrfToken,
  });
}

export function getTransactionReceipt(
  id: string,
  signal?: AbortSignal,
): Promise<{ has_receipt: boolean; data_url: string | null; mime?: string; filename?: string }> {
  return apiRequest(`/finance/transactions/${id}/receipt/`, { signal });
}

export function getTransactionApprovalHistory(
  id: string,
  signal?: AbortSignal,
): Promise<TransactionApprovalEvent[]> {
  return apiRequest<TransactionApprovalEvent[]>(
    `/finance/transactions/${id}/approval-history/`,
    { signal },
  );
}

export function searchCounterparties(
  query: string,
  signal?: AbortSignal,
): Promise<CounterpartyOption[]> {
  return apiRequest<CounterpartyOption[]>(
    `/finance/users/search/?q=${encodeURIComponent(query)}`,
    { signal },
  );
}
