import { addDays, diffDays, parseIsoDate, toIsoDate } from "@/lib/date";
import {
  categoryShares,
  toBaseAmount,
  type GetRate,
  type SplitsByTx,
} from "@/lib/ledger";
import type { Budget, BudgetPeriod, Transaction } from "@/lib/types";

export interface PeriodRange {
  prevStart: string;
  start: string;
  /** First day of the next period. */
  end: string;
}

/** Weeks start on Monday; months and years start on `startDay` (1-28). */
export function getPeriodRange(
  period: BudgetPeriod,
  todayIso: string,
  startDay: number
): PeriodRange {
  const today = parseIsoDate(todayIso);
  const y = today.getFullYear();
  const m = today.getMonth();

  if (period === "weekly") {
    const start = addDays(todayIso, -((today.getDay() + 6) % 7));
    return { prevStart: addDays(start, -7), start, end: addDays(start, 7) };
  }
  if (period === "yearly") {
    const at = (year: number) => toIsoDate(new Date(year, 0, startDay));
    const year = todayIso >= at(y) ? y : y - 1;
    return { prevStart: at(year - 1), start: at(year), end: at(year + 1) };
  }
  const at = (month: number) => toIsoDate(new Date(y, month, startDay));
  const month = today.getDate() >= startDay ? m : m - 1;
  return { prevStart: at(month - 1), start: at(month), end: at(month + 1) };
}

export interface BudgetRow {
  budget: Budget;
  range: PeriodRange;
  rolloverDelta: number;
  effectiveLimit: number;
  spent: number;
  remaining: number;
  pct: number;
  perDay: number;
}

/** Budget status for the current period, in the base currency. */
export function computeBudgetRows(input: {
  budgets: Budget[];
  transactions: Transaction[];
  splits: SplitsByTx;
  baseCurrency: string;
  getRate: GetRate;
  todayIso: string;
  startDay: number;
}): BudgetRow[] {
  const { budgets, transactions, splits, baseCurrency, getRate, todayIso } =
    input;
  if (!todayIso || budgets.length === 0) return [];

  const ranges = {
    weekly: getPeriodRange("weekly", todayIso, input.startDay),
    monthly: getPeriodRange("monthly", todayIso, input.startDay),
    yearly: getPeriodRange("yearly", todayIso, input.startDay),
  };
  const spentMap = new Map<string, number>();
  const add = (key: string, value: number) =>
    spentMap.set(key, (spentMap.get(key) || 0) + value);

  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    const base = toBaseAmount(tx, baseCurrency, getRate);
    for (const { categoryId, share } of categoryShares(tx, splits)) {
      if (!categoryId) continue;
      for (const period of ["weekly", "monthly", "yearly"] as const) {
        const r = ranges[period];
        if (tx.date < r.prevStart || tx.date >= r.end) continue;
        const slot = tx.date >= r.start ? "current" : "previous";
        add(`${period}:${slot}:${categoryId}`, base * share);
      }
    }
  }

  return budgets.map((budget) => {
    const period = budget.period || "monthly";
    const range = ranges[period];
    const limit =
      Number(budget.amount) * getRate(budget.currency, baseCurrency);
    const spent = spentMap.get(`${period}:current:${budget.category_id}`) || 0;
    const previous =
      spentMap.get(`${period}:previous:${budget.category_id}`) || 0;
    const rolloverDelta = budget.rollover ? limit - previous : 0;
    const effectiveLimit = Math.max(0, limit + rolloverDelta);
    const remaining = effectiveLimit - spent;
    const daysLeft = Math.max(1, diffDays(todayIso, range.end));
    return {
      budget,
      range,
      rolloverDelta,
      effectiveLimit,
      spent,
      remaining,
      pct: effectiveLimit > 0 ? (spent / effectiveLimit) * 100 : 100,
      perDay: remaining > 0 ? remaining / daysLeft : 0,
    };
  });
}
