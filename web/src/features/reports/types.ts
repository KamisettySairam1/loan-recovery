export type SummaryPeriod = "month" | "year";

export type MonthlyCashFlow = {
  month: string;
  income: string;
  expenses: string;
};

export type SpendingCategory = {
  category: string;
  amount: string;
};

export type FinancialSummary = {
  period?: SummaryPeriod;
  period_label?: string;
  period_months?: number;
  annual_gross_income: string | null;
  monthly_take_home_income: string | null;
  estimated_monthly_surplus: string | null;
  income: string;
  base_monthly_income?: string;
  base_period_income?: string;
  additional_income?: string;
  expenses: string;
  balance: string;
  assets: string;
  liabilities: string;
  lent: string;
  borrowed: string;
  total_owned?: string;
  total_owed?: string;
  cash_flow: string;
  net_position: string;
  savings_rate: string;
  monthly_cash_flow: MonthlyCashFlow[];
  category_breakdown: SpendingCategory[];
};
