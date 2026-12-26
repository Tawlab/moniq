import type { RecurringBill, RecurringFrequency } from "@/lib/types";

export type BillStatus = "overdue" | "due_today" | "due_soon" | "upcoming";

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function diffDaysFromToday(dueIso: string, todayIso: string): number {
  const due = parseIsoDate(dueIso);
  const today = parseIsoDate(todayIso);
  return Math.round((due.getTime() - today.getTime()) / 86400000);
}

export function getBillStatus(
  bill: RecurringBill,
  todayIso: string
): { status: BillStatus; daysDiff: number } {
  const daysDiff = diffDaysFromToday(bill.next_due_date, todayIso);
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
