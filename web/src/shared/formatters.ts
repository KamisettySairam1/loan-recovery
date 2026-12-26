export type SupportedCurrency =
  | "INR"
  | "USD"
  | "EUR"
  | "GBP"
  | "AED"
  | "SGD"
  | "CAD"
  | "AUD";

export const CURRENCY_OPTIONS: Array<{ value: SupportedCurrency; label: string; symbol: string; locale: string }> = [
  { value: "INR", label: "INR (₹) — Indian Rupee", symbol: "₹", locale: "en-IN" },
  { value: "USD", label: "USD ($) — US Dollar", symbol: "$", locale: "en-US" },
  { value: "EUR", label: "EUR (€) — Euro", symbol: "€", locale: "en-IE" },
  { value: "GBP", label: "GBP (£) — British Pound", symbol: "£", locale: "en-GB" },
  { value: "AED", label: "AED — UAE Dirham", symbol: "AED ", locale: "en-AE" },
  { value: "SGD", label: "SGD (S$) — Singapore Dollar", symbol: "S$", locale: "en-SG" },
  { value: "CAD", label: "CAD (C$) — Canadian Dollar", symbol: "C$", locale: "en-CA" },
  { value: "AUD", label: "AUD (A$) — Australian Dollar", symbol: "A$", locale: "en-AU" },
];

export const TIMEZONE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "Asia/Kolkata", label: "India Standard Time (Asia/Kolkata · UTC+05:30)" },
  { value: "UTC", label: "UTC (Coordinated Universal Time)" },
  { value: "Asia/Dubai", label: "Dubai / Gulf (Asia/Dubai · UTC+04:00)" },
  { value: "Asia/Singapore", label: "Singapore (Asia/Singapore · UTC+08:00)" },
  { value: "Europe/London", label: "London (Europe/London)" },
  { value: "Europe/Berlin", label: "Central Europe (Europe/Berlin)" },
  { value: "America/New_York", label: "US Eastern (America/New_York)" },
  { value: "America/Chicago", label: "US Central (America/Chicago)" },
  { value: "America/Los_Angeles", label: "US Pacific (America/Los_Angeles)" },
  { value: "America/Toronto", label: "Toronto (America/Toronto)" },
  { value: "Australia/Sydney", label: "Sydney (Australia/Sydney)" },
];

let activeCurrency: string = "INR";
let activeTimezone: string = "Asia/Kolkata";

export function setActiveLocalePrefs(currency?: string | null, timezone?: string | null) {
  if (currency && CURRENCY_OPTIONS.some((o) => o.value === currency.toUpperCase())) {
    activeCurrency = currency.toUpperCase();
  }
  if (timezone && timezone.trim()) {
    activeTimezone = timezone.trim();
  }
}

export function getActiveCurrency(): string {
  return activeCurrency;
}

export function getActiveTimezone(): string {
  return activeTimezone;
}

function getCurrencyMeta(code: string) {
  const upper = (code || activeCurrency || "INR").toUpperCase();
  return CURRENCY_OPTIONS.find((opt) => opt.value === upper) ?? CURRENCY_OPTIONS[0];
}

function getFormatter(locale: string) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
}

export function formatMoney(amount: string, currency?: string): string {
  const parsed = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
  if (!parsed) throw new Error("The API returned an invalid monetary amount.");
  const [, sign, whole, decimals = ""] = parsed;
  const meta = getCurrencyMeta(currency || activeCurrency);
  const fraction = decimals.padEnd(2, "0");
  return `${sign}${meta.symbol}${getFormatter(meta.locale).format(BigInt(whole))}.${fraction}`;
}

export function formatDateTimeInTimezone(iso: string | null | undefined, includeTime = true): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: activeTimezone || "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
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
 * Formats a numeric string with commas matching the active currency locale
 * (Indian grouping for INR, standard grouping for international currencies).
 */
export function formatMoneyInput(raw: string | null | undefined): string {
  if (!raw) return "";
  const sanitized = sanitizeMoneyInput(raw);
  if (!sanitized) return "";
  const dotIndex = sanitized.indexOf(".");
  const wholeRaw = dotIndex === -1 ? sanitized : sanitized.slice(0, dotIndex);
  const normalizedWhole = wholeRaw.replace(/^0+(?=\d)/, "") || "0";
  const meta = getCurrencyMeta(activeCurrency);
  let formattedWhole: string;
  try {
    formattedWhole = getFormatter(meta.locale).format(BigInt(normalizedWhole));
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
