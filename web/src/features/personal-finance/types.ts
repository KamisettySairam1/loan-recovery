import type { LifecycleRecord } from "../../shared/lifecycle";

export type AssetType = string;

export type FinancialAsset = LifecycleRecord & {
  id: string;
  name: string;
  asset_type: AssetType;
  value: string;
  currency: string;
  as_of_date: string;
  description: string;
  created_at: string;
  updated_at: string;
};

export type FinancialAssetInput = {
  name: string;
  asset_type: AssetType;
  value: string;
  as_of_date: string;
  description: string;
};

export type LiabilityType = string;

export type FinancialLiability = LifecycleRecord & {
  id: string;
  name: string;
  liability_type: LiabilityType;
  outstanding_amount: string;
  currency: string;
  due_date: string | null;
  description: string;
  created_at: string;
  updated_at: string;
};

export type FinancialLiabilityInput = {
  name: string;
  liability_type: LiabilityType;
  outstanding_amount: string;
  due_date: string;
  description: string;
};

export type MonthlyBudget = LifecycleRecord & {
  id: string;
  month: string;
  category: string;
  limit_amount: string;
  actual_spending: string;
  created_at: string;
  updated_at: string;
};

export type MonthlyBudgetInput = {
  month: string;
  category: string;
  limit_amount: string;
};

export type GoalStatus = "active" | "paused" | "completed";

export type FinancialGoal = LifecycleRecord & {
  id: string;
  name: string;
  target_amount: string;
  current_amount: string;
  currency: string;
  target_date: string | null;
  status: GoalStatus;
  description: string;
  created_at: string;
  updated_at: string;
};

export type FinancialGoalInput = {
  name: string;
  target_amount: string;
  current_amount: string;
  target_date: string;
  status: GoalStatus;
  description: string;
};
