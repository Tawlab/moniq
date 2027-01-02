import type { TransactionInput } from "@/lib/db";
import { addDays, diffDays, parseIsoDate, toIsoDate } from "@/lib/date";
import type { GetRate } from "@/lib/ledger";
import type { Account, RecurringBill, RecurringFrequency } from "@/lib/types";

export type BillStatus = "overdue" | "due_today" | "due_soon" | "upcoming";

export function getBillStatus(
  bill: RecurringBill,
  todayIso: string
): { status: BillStatus; daysDiff: number } {
  const daysDiff = diffDays(todayIso, bill.next_due_date);
  const remindDays = Number(bill.remind_days_before ?? 3);

  if (daysDiff < 0) return { status: "overdue", daysDiff };
  if (daysDiff === 0) return { status: "due_today", daysDiff };
  if (daysDiff <= remindDays) return { status: "due_soon", daysDiff };
  return { status: "upcoming", daysDiff };
}

export function computeNextDueDate(bill: {
  next_due_date: string;
  frequency: RecurringFrequency;
  interval_value?: number | null;
  day_of_month?: number | null;
}): string {
  const interval = Math.max(1, Number(bill.interval_value) || 1);
  const current = parseIsoDate(bill.next_due_date);

  if (bill.frequency === "daily") {
    current.setDate(current.getDate() + interval);
    return toIsoDate(current);
  }

  if (bill.frequency === "weekly") {
    current.setDate(current.getDate() + interval * 7);
    return toIsoDate(current);
  }

  if (bill.frequency === "monthly") {
    const targetMonthIndex = current.getMonth() + interval;
    const targetYear =
      current.getFullYear() + Math.floor(targetMonthIndex / 12);
    const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
    const lastDay = new Date(targetYear, normalizedMonth + 1, 0).getDate();
    const desiredDay = bill.day_of_month
      ? Math.min(bill.day_of_month, lastDay)
      : Math.min(current.getDate(), lastDay);
    return toIsoDate(new Date(targetYear, normalizedMonth, desiredDay));
  }

  // yearly
  const targetYear = current.getFullYear() + interval;
  const targetMonth = current.getMonth();
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const desiredDay = Math.min(current.getDate(), lastDay);
  return toIsoDate(new Date(targetYear, targetMonth, desiredDay));
}

/** Days of a month (1-31) on which a bill falls due, from its next due date. */
export function dueDaysInMonth(
  bill: RecurringBill,
  year: number,
  month: number
): number[] {
  const start = toIsoDate(new Date(year, month, 1));
  const end = toIsoDate(new Date(year, month + 1, 1));
  let due = bill.next_due_date;

  // Daily and weekly bills can be many steps away: jump close to the month.
  const step =
    (bill.frequency === "daily" ? 1 : bill.frequency === "weekly" ? 7 : 0) *
    Math.max(1, Number(bill.interval_value) || 1);
  if (step > 0 && due < start) {
    due = addDays(due, Math.ceil(diffDays(due, start) / step) * step);
  }

  const days: number[] = [];
  while (due < end) {
    if (due >= start) days.push(Number(due.slice(8, 10)));
    due = computeNextDueDate({ ...bill, next_due_date: due });
  }
  return days;
}

/** The transaction that pays a bill, converted to the account's currency. */
export function buildBillPayment(
  bill: RecurringBill,
  account: Account,
  baseCurrency: string,
  getRate: GetRate,
  date: string
): TransactionInput {
  const amount = Number(bill.amount) * getRate(bill.currency, account.currency);
  return {
    account_id: account.id,
    to_account_id: null,
    category_id: bill.category_id,
    type: bill.type,
    amount: Number(amount.toFixed(2)),
    currency: account.currency,
    exchange_rate: getRate(account.currency, baseCurrency),
    base_currency: baseCurrency,
    to_amount: null,
    date,
    payee: bill.title,
    note:
      bill.currency === account.currency
        ? `Recurring: ${bill.title}`
        : `Recurring: ${bill.title} (${bill.amount} ${bill.currency})`,
    tags: ["recurring"],
  };
}

export function computeMonthlyEquivalent(bill: RecurringBill): number {
  const amt = Number(bill.amount) || 0;
  const interval = Math.max(1, Number(bill.interval_value) || 1);
  switch (bill.frequency) {
    case "daily":
      return (amt * 30) / interval;
    case "weekly":
      return (amt * 4.33) / interval;
    case "monthly":
      return amt / interval;
    case "yearly":
      return amt / (12 * interval);
  }
}

export function formatScheduleRule(
  bill: RecurringBill,
  locale: "th" | "en"
): string {
  const n = Math.max(1, Number(bill.interval_value) || 1);
  if (locale === "th") {
    const unitMap: Record<RecurringFrequency, string> = {
      daily: "วัน",
      weekly: "สัปดาห์",
      monthly: "เดือน",
      yearly: "ปี",
    };
    const base =
      n === 1 ? `ทุก${unitMap[bill.frequency]}` : `ทุก ${n} ${unitMap[bill.frequency]}`;
    if (bill.frequency === "monthly" && bill.day_of_month) {
      return `${base} (วันที่ ${bill.day_of_month})`;
    }
    return base;
  }

  const unitMap: Record<RecurringFrequency, [string, string]> = {
    daily: ["day", "days"],
    weekly: ["week", "weeks"],
    monthly: ["month", "months"],
    yearly: ["year", "years"],
  };
  const [sing, plur] = unitMap[bill.frequency];
  const base = n === 1 ? `Every ${sing}` : `Every ${n} ${plur}`;
  if (bill.frequency === "monthly" && bill.day_of_month) {
    return `${base} (Day ${bill.day_of_month})`;
  }
  return base;
}
