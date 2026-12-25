import type { LifecycleRecord } from "../../shared/lifecycle";
import type { InterestRateType, LoanCategory } from "./loanCatalog";

export type LoanDirection = "lent" | "borrowed";
export type LoanStatus = "active" | "pending" | "settled" | "disputed";
export type RecordFrequency = "one_time" | "daily" | "monthly" | "annually";

export type LoanSummaryMetrics = {
  effective_annual_rate: number;
  is_rate_estimated: boolean;
  indicative_range: string;
  estimated_emi: number | null;
  total_interest: number | null;
  total_payable: number;
  outstanding_principal: number;
};

export type LoanYearlyScheduleRow = {
  year: number;
  months: number;
  opening_balance: number;
  principal_paid: number;
  interest_paid: number;
  total_paid: number;
  closing_balance: number;
};

export type LoanStressScenario = {
  delta_pct: number;
  label: string;
  annual_rate: number;
  emi: number;
  emi_delta: number;
  total_interest: number;
  interest_delta: number;
  same_emi_tenure_months: number | null;
  same_emi_negative_amort: boolean;
};

export type LoanScheduleResponse = {
  reference: string;
  currency: string;
  loan_category: LoanCategory;
  lender_institution: string;
  interest_rate_type: InterestRateType;
  benchmark_name: string;
  rate_spread: string | null;
  last_rate_reset_date: string | null;
  effective_annual_rate: number;
  is_rate_estimated: boolean;
  tenure_months: number | null;
  summary: LoanSummaryMetrics;
  yearly_schedule: LoanYearlyScheduleRow[];
  stress_test: LoanStressScenario[];
  disclaimer: string;
};

export type LoanRecord = LifecycleRecord & {
  id: string;
  reference: string;
  counterparty_name: string;
  loan_category?: LoanCategory;
  lender_institution?: string;
  direction: LoanDirection;
  principal: string;
  outstanding: string;
  currency: string;
  interest_rate_type?: InterestRateType;
  annual_interest_rate?: string | null;
  benchmark_name?: string;
  rate_spread?: string | null;
  frequency?: RecordFrequency;
  has_monthly_repayment?: boolean;
  tenure_months?: number | null;
  start_date?: string | null;
  monthly_emi?: string | null;
  processing_fee?: string;
  last_rate_reset_date?: string | null;
  notes?: string;
  due_date: string;
  status: LoanStatus;
  change_reason?: string;
  loan_summary?: LoanSummaryMetrics;
  created_at: string;
};

export type LoanInput = {
  counterparty_name: string;
  loan_category?: LoanCategory;
  lender_institution?: string;
  direction: LoanDirection | "";
  principal: string;
  outstanding?: string;
  interest_rate_type?: InterestRateType;
  annual_interest_rate?: string | null;
  benchmark_name?: string;
  rate_spread?: string | null;
  frequency?: RecordFrequency;
  has_monthly_repayment?: boolean;
  tenure_months?: number | null;
  start_date?: string | null;
  monthly_emi?: string | null;
  processing_fee?: string;
  last_rate_reset_date?: string | null;
  notes?: string;
  due_date: string;
  status?: LoanStatus;
  change_reason?: string;
};
