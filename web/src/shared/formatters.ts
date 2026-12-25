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

/**
 * Strips commas/spaces/symbols from user-typed monetary text while keeping
 * digits and at most one decimal point with up to 2 fractional digits.
 */
export function sanitizeMoneyInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const dotIndex = cleaned.indexOf(".");
  if (dotIndex === -1) return cleaned;
  const whole = cleaned.slice(0, dotIndex);
  const fraction = cleaned.slice(dotIndex + 1).replace(/\./g, "").slice(0, 2);
  return `${whole || "0"}.${fraction}`;
}

/**
 * Formats a numeric string with Indian commas (e.g. "10000" -> "10,000",
 * "100000.5" -> "1,00,000.5") while keeping an in-progress trailing decimal.
 */
export function formatMoneyInput(raw: string | null | undefined): string {
  if (!raw) return "";
  const sanitized = sanitizeMoneyInput(raw);
  if (!sanitized) return "";
  const dotIndex = sanitized.indexOf(".");
  const wholeRaw = dotIndex === -1 ? sanitized : sanitized.slice(0, dotIndex);
  const normalizedWhole = wholeRaw.replace(/^0+(?=\d)/, "") || "0";
  let formattedWhole: string;
  try {
    formattedWhole = integerFormatter.format(BigInt(normalizedWhole));
  } catch {
    formattedWhole = normalizedWhole;
  }
  if (dotIndex === -1) return formattedWhole;
  return `${formattedWhole}.${sanitized.slice(dotIndex + 1)}`;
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
