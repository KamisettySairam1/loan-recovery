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
  annual_gross_income: string | null;
  monthly_take_home_income: string | null;
  estimated_monthly_surplus: string | null;
  income: string;
  base_monthly_income?: string;
  additional_income?: string;
  expenses: string;
  balance: string;
  assets: string;
  liabilities: string;
  lent: string;
  borrowed: string;
  cash_flow: string;
  net_position: string;
  savings_rate: string;
  monthly_cash_flow: MonthlyCashFlow[];
  category_breakdown: SpendingCategory[];
};
