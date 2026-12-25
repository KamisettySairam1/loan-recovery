import type { SelectOption } from "../../components/ui/FormField";

export type LoanCategory =
  | "home_loan"
  | "car_loan"
  | "personal_loan"
  | "education_loan"
  | "business_loan"
  | "gold_loan"
  | "credit_card_emi"
  | "informal_personal"
  | "other";

export type InterestRateType = "fixed" | "floating" | "interest_free";

export const loanCategoryOptions: SelectOption[] = [
  { value: "home_loan", label: "Home / Mortgage loan" },
  { value: "car_loan", label: "Auto / Car loan" },
  { value: "personal_loan", label: "Personal loan" },
  { value: "education_loan", label: "Education / Student loan" },
  { value: "business_loan", label: "Business loan" },
  { value: "gold_loan", label: "Gold / Collateral loan" },
  { value: "credit_card_emi", label: "Credit card EMI / BNPL" },
  { value: "informal_personal", label: "Friend / Family loan" },
  { value: "other", label: "Other loan" },
];

export const interestRateTypeOptions: SelectOption[] = [
  { value: "fixed", label: "Fixed / Standard rate" },
  { value: "floating", label: "Floating / Variable rate" },
  { value: "interest_free", label: "Interest-free (0%)" },
];

export const bankInstitutionSuggestions: SelectOption[] = [
  { value: "SBI (State Bank of India)", label: "SBI (India)" },
  { value: "HDFC Bank", label: "HDFC Bank (India)" },
  { value: "ICICI Bank", label: "ICICI Bank (India)" },
  { value: "Axis Bank", label: "Axis Bank (India)" },
  { value: "Kotak Mahindra Bank", label: "Kotak Mahindra (India)" },
  { value: "Bank of Baroda", label: "Bank of Baroda (India)" },
  { value: "Punjab National Bank (PNB)", label: "PNB (India)" },
  { value: "IDFC FIRST Bank", label: "IDFC FIRST Bank (India)" },
  { value: "Chase Bank", label: "Chase (US)" },
  { value: "Bank of America", label: "Bank of America (US)" },
  { value: "Wells Fargo", label: "Wells Fargo (US)" },
  { value: "HSBC", label: "HSBC (UK / Global)" },
  { value: "Barclays", label: "Barclays (UK)" },
  { value: "Citibank", label: "Citibank (Global)" },
  { value: "DBS Bank", label: "DBS (Singapore)" },
  { value: "Emirates NBD", label: "Emirates NBD (UAE)" },
];

export const benchmarkSuggestions: SelectOption[] = [
  { value: "RBI Repo (EBLR)", label: "RBI Repo / EBLR (India)" },
  { value: "MCLR", label: "Bank MCLR (India)" },
  { value: "SOFR", label: "SOFR (US / Global)" },
  { value: "US Prime Rate", label: "US Prime Rate" },
  { value: "Bank of England Base Rate", label: "BoE Base Rate (UK)" },
  { value: "EURIBOR", label: "EURIBOR (Europe)" },
  { value: "SORA", label: "SORA (Singapore)" },
];

export const CATEGORY_DEFAULT_RATES: Record<LoanCategory, { rate: number; range: string; tenure: number; benchmark: string }> = {
  home_loan: { rate: 8.65, range: "8.35% – 9.50%", tenure: 240, benchmark: "RBI Repo (EBLR)" },
  car_loan: { rate: 9.1, range: "8.70% – 10.50%", tenure: 60, benchmark: "" },
  personal_loan: { rate: 11.5, range: "10.50% – 16.00%", tenure: 36, benchmark: "" },
  education_loan: { rate: 9.25, range: "8.50% – 11.50%", tenure: 120, benchmark: "RBI Repo (EBLR)" },
  business_loan: { rate: 12.0, range: "10.00% – 16.00%", tenure: 60, benchmark: "" },
  gold_loan: { rate: 9.5, range: "8.80% – 12.00%", tenure: 12, benchmark: "" },
  credit_card_emi: { rate: 15.0, range: "12.00% – 24.00%", tenure: 12, benchmark: "" },
  informal_personal: { rate: 0, range: "0% (custom)", tenure: 12, benchmark: "" },
  other: { rate: 10.0, range: "Custom", tenure: 24, benchmark: "" },
};

const BANK_HOME_ESTIMATES: Array<[string, number]> = [
  ["sbi", 8.5],
  ["state bank of india", 8.5],
  ["hdfc", 8.75],
  ["icici", 8.75],
  ["axis", 8.75],
  ["kotak", 8.7],
  ["pnb", 8.45],
  ["punjab national", 8.45],
  ["bank of baroda", 8.4],
  ["canara", 8.45],
  ["union bank", 8.4],
  ["idfc first", 8.85],
  ["chase", 6.5],
  ["bank of america", 6.6],
  ["wells fargo", 6.55],
  ["hsbc", 4.95],
  ["barclays", 4.85],
  ["citibank", 6.4],
  ["dbs", 3.0],
  ["emirates nbd", 4.5],
];

export function estimateIndicativeRate(
  category: LoanCategory,
  institution: string,
  rateType: InterestRateType,
): { rate: number; sourceLabel: string } {
  if (rateType === "interest_free") {
    return { rate: 0, sourceLabel: "Interest-free (0%)" };
  }
  const lower = institution.trim().toLowerCase();
  if (category === "home_loan" && lower) {
    for (const [key, rate] of BANK_HOME_ESTIMATES) {
      if (lower.includes(key)) {
        return {
          rate,
          sourceLabel: `Typical indicative ${institution.trim()} home loan rate`,
        };
      }
    }
  }
  const fallback = CATEGORY_DEFAULT_RATES[category] ?? CATEGORY_DEFAULT_RATES.other;
  return {
    rate: fallback.rate,
    sourceLabel: `Typical indicative rate (${fallback.range})`,
  };
}

export function previewEmi(
  principal: number,
  annualRatePct: number,
  tenureMonths: number,
): { emi: number; totalInterest: number; totalPayable: number } | null {
  if (!Number.isFinite(principal) || principal <= 0 || !Number.isFinite(tenureMonths) || tenureMonths <= 0) {
    return null;
  }
  let emi: number;
  if (!Number.isFinite(annualRatePct) || annualRatePct <= 0) {
    emi = principal / tenureMonths;
  } else {
    const r = annualRatePct / 12 / 100;
    const factor = (1 + r) ** tenureMonths;
    emi = (principal * r * factor) / (factor - 1);
  }
  const roundedEmi = Math.round(emi * 100) / 100;
  const totalPayable = Math.round(roundedEmi * tenureMonths * 100) / 100;
  const totalInterest = Math.round(Math.max(0, totalPayable - principal) * 100) / 100;
  return { emi: roundedEmi, totalInterest, totalPayable };
}

export function formatTenureLabel(months: number | null | undefined): string {
  if (!months || months <= 0) return "—";
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (years > 0 && rem > 0) return `${years}y ${rem}m (${months} mo)`;
  if (years > 0) return `${years} ${years === 1 ? "year" : "years"} (${months} mo)`;
  return `${months} ${months === 1 ? "month" : "months"}`;
}
