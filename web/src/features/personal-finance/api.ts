import { apiRequest, fetchAllPages } from "../../shared/api";
import type { LifecyclePatch } from "../../shared/lifecycle";
import type {
  FinancialAsset,
  FinancialAssetInput,
  FinancialGoal,
  FinancialGoalInput,
  FinancialLiability,
  FinancialLiabilityInput,
  MonthlyBudget,
  MonthlyBudgetInput,
} from "./types";

async function listRecords<RecordType>(
  path: string,
  signal?: AbortSignal,
): Promise<RecordType[]> {
  return fetchAllPages<RecordType>(path, signal);
}

function createRecord<RecordType, Input>(
  path: string,
  input: Input,
  csrfToken: string,
): Promise<RecordType> {
  return apiRequest<RecordType>(path, {
    method: "POST",
    body: input,
    csrfToken,
  });
}

function updateRecord<RecordType, Input extends object>(
  path: string,
  id: string,
  input: Partial<Input & LifecyclePatch>,
  csrfToken: string,
): Promise<RecordType> {
  return apiRequest<RecordType>(`${path}${id}/`, {
    method: "PATCH",
    body: input,
    csrfToken,
  });
}

function deleteRecord(path: string, id: string, csrfToken: string): Promise<void> {
  return apiRequest<void>(`${path}${id}/`, {
    method: "DELETE",
    csrfToken,
  });
}

const paths = {
  assets: "/finance/assets/",
  liabilities: "/finance/liabilities/",
  budgets: "/finance/budgets/",
  goals: "/finance/goals/",
};

export const listAssets = (signal?: AbortSignal) =>
  listRecords<FinancialAsset>(paths.assets, signal);
export const createAsset = (input: FinancialAssetInput, csrfToken: string) =>
  createRecord<FinancialAsset, FinancialAssetInput>(paths.assets, input, csrfToken);
export const updateAsset = (
  id: string,
  input: Partial<FinancialAssetInput & LifecyclePatch>,
  csrfToken: string,
) => updateRecord<FinancialAsset, FinancialAssetInput>(paths.assets, id, input, csrfToken);
export const deleteAsset = (id: string, csrfToken: string) =>
  deleteRecord(paths.assets, id, csrfToken);

export const listLiabilities = (signal?: AbortSignal) =>
  listRecords<FinancialLiability>(paths.liabilities, signal);
export const createLiability = (
  input: FinancialLiabilityInput,
  csrfToken: string,
) => createRecord<
  FinancialLiability,
  Omit<FinancialLiabilityInput, "due_date"> & { due_date: string | null }
>(
  paths.liabilities,
  { ...input, due_date: input.due_date || null },
  csrfToken,
);
export const updateLiability = (
  id: string,
  input: Partial<FinancialLiabilityInput & LifecyclePatch>,
  csrfToken: string,
) => {
  const body: Partial<Omit<FinancialLiabilityInput, "due_date"> & {
    due_date: string | null;
  } & LifecyclePatch> = { ...input };
  if ("due_date" in input) {
    body.due_date = input.due_date || null;
  }
  return updateRecord<FinancialLiability, Omit<FinancialLiabilityInput, "due_date"> & {
    due_date: string | null;
  }>(paths.liabilities, id, body, csrfToken);
};
export const deleteLiability = (id: string, csrfToken: string) =>
  deleteRecord(paths.liabilities, id, csrfToken);

export const listBudgets = (signal?: AbortSignal) =>
  listRecords<MonthlyBudget>(paths.budgets, signal);
export const createBudget = (input: MonthlyBudgetInput, csrfToken: string) =>
  createRecord<MonthlyBudget, Omit<MonthlyBudgetInput, "month"> & { month: string }>(
    paths.budgets,
    { ...input, month: `${input.month}-01` },
    csrfToken,
  );
export const updateBudget = (
  id: string,
  input: Partial<MonthlyBudgetInput & LifecyclePatch>,
  csrfToken: string,
) => {
  const body: Partial<Omit<MonthlyBudgetInput, "month"> & {
    month: string;
  } & LifecyclePatch> = { ...input };
  if (input.month !== undefined) {
    body.month = input.month.length === 7 ? `${input.month}-01` : input.month;
  }
  return updateRecord<MonthlyBudget, Omit<MonthlyBudgetInput, "month"> & { month: string }>(
    paths.budgets,
    id,
    body,
    csrfToken,
  );
};
export const deleteBudget = (id: string, csrfToken: string) =>
  deleteRecord(paths.budgets, id, csrfToken);

export const listGoals = (signal?: AbortSignal) =>
  listRecords<FinancialGoal>(paths.goals, signal);
export const createGoal = (input: FinancialGoalInput, csrfToken: string) =>
  createRecord<FinancialGoal, Omit<FinancialGoalInput, "target_date"> & {
    target_date: string | null;
  }>(paths.goals, { ...input, target_date: input.target_date || null }, csrfToken);
export const updateGoal = (
  id: string,
  input: Partial<FinancialGoalInput & LifecyclePatch>,
  csrfToken: string,
) => {
  const body: Partial<Omit<FinancialGoalInput, "target_date"> & {
    target_date: string | null;
  } & LifecyclePatch> = { ...input };
  if ("target_date" in input) {
    body.target_date = input.target_date || null;
  }
  return updateRecord<FinancialGoal, Omit<FinancialGoalInput, "target_date"> & {
    target_date: string | null;
  }>(paths.goals, id, body, csrfToken);
};
export const deleteGoal = (id: string, csrfToken: string) =>
  deleteRecord(paths.goals, id, csrfToken);
