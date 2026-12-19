export const reportPage = {
  eyebrow: "YOUR FINANCIAL PICTURE",
  title: "Reports",
  description: "Understand your cash flow and recorded obligations.",
  summaryTitle: "This month",
  chartTitle: "Cash flow",
  chartDescription: "Income and expenses over the last six months.",
  emptyChartDescription: "Monthly cash flow will appear as you add records.",
  series: [
    { key: "income", label: "Income", color: "#328d74", tooltip: "Income recorded during each month." },
    { key: "expenses", label: "Expenses", color: "#db8b68", tooltip: "Expenses recorded during each month." },
  ],
  metrics: [
    { key: "income", label: "Income", description: "Income recorded this month.", tone: "mint", icon: "↗" },
    { key: "expenses", label: "Expenses", description: "Expenses recorded this month.", tone: "peach", icon: "↘" },
    { key: "cash_flow", label: "Cash flow", description: "Income minus expenses this month.", tone: "blue", icon: "≈" },
    { key: "balance", label: "Account balances", description: "Cash and account balances.", tone: "mint", icon: "₹" },
    { key: "lent", label: "Money lent", description: "Outstanding amounts you have lent.", tone: "peach", icon: "↗" },
    { key: "borrowed", label: "Money borrowed", description: "Outstanding amounts you have borrowed.", tone: "blue", icon: "↘" },
  ],
} as const;
