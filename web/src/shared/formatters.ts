const integerFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

export function formatMoney(amount: string, currency = "INR"): string {
  const parsed = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
  if (!parsed) throw new Error("The API returned an invalid monetary amount.");
  const [, sign, whole, decimals = ""] = parsed;
  const symbol = currency === "INR" ? "₹" : currency;
  const fraction = decimals.padEnd(2, "0");
  return `${sign}${symbol}${integerFormatter.format(BigInt(whole))}.${fraction}`;
}

export function formatOptionLabel(
  value: string,
  options: Array<{ value: string; label: string }>,
): string {
  const known = options.find((opt) => opt.value === value);
  if (known) return known.label;
  const cleaned = value.replace(/[_-]+/g, " ").trim();
  if (!cleaned) return "General";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}
