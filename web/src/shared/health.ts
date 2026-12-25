export type HealthTone = "safe" | "warning" | "danger" | "neutral";

export type HealthMeta = {
  tone: HealthTone;
  label: string;
};

export function savingsRateHealth(ratePercent: number, hasIncome: boolean): HealthMeta {
  if (!hasIncome) return { tone: "neutral", label: "No income" };
  if (ratePercent >= 20) return { tone: "safe", label: "Safe" };
  if (ratePercent >= 0) return { tone: "warning", label: "Caution" };
  return { tone: "danger", label: "Overspending" };
}

export function cashFlowHealth(cashFlow: number, income: number): HealthMeta {
  if (cashFlow < 0) return { tone: "danger", label: "Deficit" };
  if (income > 0 && cashFlow >= income * 0.1) return { tone: "safe", label: "Healthy" };
  if (income === 0 && cashFlow === 0) return { tone: "neutral", label: "Neutral" };
  return { tone: "warning", label: "Tight" };
}

export function netPositionHealth(netPosition: number): HealthMeta {
  if (netPosition > 0) return { tone: "safe", label: "Positive" };
  if (netPosition === 0) return { tone: "warning", label: "Break-even" };
  return { tone: "danger", label: "At risk" };
}

export function debtLoadHealth(borrowed: number, monthlyIncome: number): HealthMeta {
  if (borrowed <= 0) return { tone: "safe", label: "Debt-free" };
  if (monthlyIncome > 0 && borrowed <= monthlyIncome * 3) {
    return { tone: "warning", label: "Manageable" };
  }
  return { tone: "danger", label: "High load" };
}

export function formatCompactInr(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(abs % 10_000_000 === 0 ? 0 : 1)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(abs % 100_000 === 0 ? 0 : 1)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(abs % 1_000 === 0 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}
