import { dayInMonth, nextDayOfMonth, addDays, parseIsoDate } from "@/lib/date";
import { isItemPaid, type PlanWithItems } from "@/lib/installment";
import { accountDeltas } from "@/lib/ledger";
import type { Account, Transaction } from "@/lib/types";

export interface CardStatement {
  cutoff: string;
  /** Null when the card has no due day. */
  due: string | null;
  /**
   * past: a later statement has closed, so anything unpaid rolled into it.
   * current: the latest closed statement. open: still collecting charges, so
   * its amount is an estimate. future: nothing is known yet.
   */
  phase: "past" | "current" | "open" | "future";
  billed: number;
  remaining: number;
}

/**
 * Statements of a credit card, worked out from recorded transactions, so they
 * can differ from the bank's. A cutoff day belongs to the statement it closes.
 */
export function createCardStatements(
  account: Account,
  transactions: Transaction[],
  plans: PlanWithItems[],
  todayIso: string
) {
  const billingDay = account.billing_day;
  const changes: { date: string; delta: number }[] = [];
  for (const tx of transactions) {
    for (const d of accountDeltas(tx)) {
      if (d.accountId === account.id) {
        changes.push({ date: tx.date, delta: d.delta });
      }
    }
  }
  // Instalments charged to the card but not yet recorded as transactions.
  const pending = plans
    .filter((p) => p.account_id === account.id)
    .flatMap((p) => p.items.filter((i) => !isItemPaid(i)));

  const owedAt = (date: string) => {
    let owed = -(Number(account.initial_balance) || 0);
    for (const c of changes) if (c.date <= date) owed -= c.delta;
    for (const i of pending) if (i.due_date <= date) owed += Number(i.amount);
    return owed;
  };
  const clean = (n: number) => (n < 0.005 ? 0 : Math.round(n * 100) / 100);

  /** The statement closing in a given month; null without a billing day. */
  const forMonth = (year: number, month: number): CardStatement | null => {
    if (!billingDay) return null;
    const cutoff = dayInMonth(year, month, billingDay);
    const next = dayInMonth(year, month + 1, billingDay);
    const previous = dayInMonth(year, month - 1, billingDay);
    const due = account.due_day
      ? nextDayOfMonth(addDays(cutoff, 1), account.due_day)
      : null;

    if (cutoff >= todayIso) {
      const isOpen = previous < todayIso;
      if (!isOpen) {
        return { cutoff, due, phase: "future", billed: 0, remaining: 0 };
      }
      const closed = forMonth(year, month - 1);
      const estimate = clean(owedAt(cutoff) - (closed?.remaining ?? 0));
      return {
        cutoff,
        due,
        phase: "open",
        billed: estimate,
        remaining: estimate,
      };
    }

    const billed = clean(owedAt(cutoff));
    let paid = 0;
    for (const c of changes) {
      if (c.delta > 0 && c.date > cutoff && c.date <= next) paid += c.delta;
    }
    return {
      cutoff,
      due,
      phase: next < todayIso ? "past" : "current",
      billed,
      remaining: clean(billed - paid),
    };
  };

  /** The latest closed statement. */
  const current = (): CardStatement | null => {
    const today = parseIsoDate(todayIso);
    const y = today.getFullYear();
    const m = today.getMonth();
    const thisMonth = forMonth(y, m);
    return thisMonth?.phase === "current" ? thisMonth : forMonth(y, m - 1);
  };

  return { forMonth, current };
}
