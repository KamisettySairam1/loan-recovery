export type MonthlyCashFlow = {
  month: string;
  income: string;
  expenses: string;
};

export type FinancialSummary = {
  income: string;
  expenses: string;
  balance: string;
  lent: string;
  borrowed: string;
  cash_flow: string;
  monthly_cash_flow: MonthlyCashFlow[];
};
