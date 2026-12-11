import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Berlin",
  "America/Toronto",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Australia/Sydney",
] as const;

export const COMMON_CURRENCIES = [
  "USD",
  "CAD",
  "INR",
  "EUR",
  "GBP",
  "AED",
  "SGD",
  "AUD",
] as const;

export function formatInTenantTz(
  date: Date | string | null | undefined,
  timezone = "UTC",
  pattern = "yyyy-MM-dd HH:mm"
): string {
  if (!date) return "-";
  try {
    const d = typeof date === "string" ? new Date(date) : date;
    if (Number.isNaN(d.getTime())) return "-";
    return formatInTimeZone(d, timezone || "UTC", pattern);
  } catch {
    return "-";
  }
}

export function formatTenantDateOnly(
  date: Date | string | null | undefined,
  timezone = "UTC"
): string {
  return formatInTenantTz(date, timezone, "dd MMM yyyy");
}

export function formatTenantDateTime(
  date: Date | string | null | undefined,
  timezone = "UTC"
): string {
  return formatInTenantTz(date, timezone, "dd MMM yyyy, hh:mm a");
}

export function getTenantDayBounds(dateStr: string, timezone = "UTC") {
  // dateStr formatted YYYY-MM-DD in tenant timezone -> UTC [start, end]
  const startUtc = fromZonedTime(`${dateStr}T00:00:00.000`, timezone || "UTC");
  const endUtc = fromZonedTime(`${dateStr}T23:59:59.999`, timezone || "UTC");
  return { startUtc, endUtc };
}

export function getTodayDateStringInTz(timezone = "UTC"): string {
  return formatInTimeZone(new Date(), timezone || "UTC", "yyyy-MM-dd");
}

export function formatMoney(
  amount: number | string | null | undefined,
  currency = "USD"
): string {
  const num = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(num) ? num : 0);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}
