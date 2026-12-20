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
  income: string;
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
