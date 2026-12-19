const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function formatCurrency(amount: number): string {
  return currencyFormatter.format(amount);
}

export function formatPaise(amountPaise: number): string {
  return currencyFormatter.format(amountPaise / 100);
}

export function formatDueDate(isoDate: string): string {
  const dueDate = new Date(`${isoDate}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const daysUntilDue = Math.round((dueDate.getTime() - today.getTime()) / 86_400_000);
  if (daysUntilDue === 0) return "Today";
  if (daysUntilDue === -1) return "Yesterday";

  return dateFormatter.format(dueDate);
}
