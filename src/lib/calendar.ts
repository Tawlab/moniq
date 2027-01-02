import { createCardStatements } from "@/lib/cards";
import { diffDays, dayInMonth, toIsoDate } from "@/lib/date";
import { isItemPaid, type PlanWithItems } from "@/lib/installment";
import type { GetRate } from "@/lib/ledger";
import { dueDaysInMonth, getBillStatus, type BillStatus } from "@/lib/recurring";
import type {
  Account,
  InstallmentItem,
  RecurringBill,
  Transaction,
} from "@/lib/types";

/** Something that can be paid from the calendar or the notification bell. */
export type PayTarget =
  | { kind: "bill"; bill: RecurringBill }
  | { kind: "installment"; plan: PlanWithItems; item: InstallmentItem }
  | { kind: "card"; account: Account; amount: number };

export type EventKind =
  | "expense"
  | "income"
  | "transfer"
  | "bill"
  | "installment"
  | "cutoff"
  | "cardDue";

export interface CalendarEvent {
  key: string;
  date: string;
  kind: EventKind;
  title: string;
  detail?: string;
  amount: number | null;
  currency: string;
  direction: "in" | "out" | null;
  /** info: shown for reference; estimate: the amount can still change. */
  status: "done" | "due" | "overdue" | "estimate" | "info";
  /** Whether the amount is part of the month's "still to pay" total. */
  counts: boolean;
  transaction?: Transaction;
  target?: PayTarget;
}

export interface CalendarInput {
  transactions: Transaction[];
  bills: RecurringBill[];
  plans: PlanWithItems[];
  accounts: Account[];
  todayIso: string;
}

export function buildMonthEvents(
  input: CalendarInput,
  year: number,
  month: number
): CalendarEvent[] {
  const { transactions, bills, plans, accounts, todayIso } = input;
  const start = toIsoDate(new Date(year, month, 1));
  const end = toIsoDate(new Date(year, month + 1, 1));
  const inMonth = (d: string) => d >= start && d < end;
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const events: CalendarEvent[] = [];

  for (const tx of transactions) {
    if (!inMonth(tx.date)) continue;
    const from = accountById.get(tx.account_id)?.name ?? "";
    const to = accountById.get(tx.to_account_id ?? "")?.name ?? "";
    events.push({
      key: `tx-${tx.id}`,
      date: tx.date,
      kind: tx.type,
      title: tx.type === "transfer" ? `${from} → ${to}` : tx.payee || "",
      detail: tx.type === "transfer" ? undefined : from,
      amount: Number(tx.amount),
      currency: tx.currency,
      direction:
        tx.type === "income" ? "in" : tx.type === "expense" ? "out" : null,
      status: "done",
      counts: false,
      transaction: tx,
    });
  }

  for (const bill of bills) {
    if (!bill.is_active) continue;
    for (const day of dueDaysInMonth(bill, year, month)) {
      const date = dayInMonth(year, month, day);
      events.push({
        key: `bill-${bill.id}-${date}`,
        date,
        kind: "bill",
        title: bill.title,
        detail: accountById.get(bill.account_id ?? "")?.name,
        amount: Number(bill.amount),
        currency: bill.currency,
        direction: bill.type === "income" ? "in" : "out",
        status: date < todayIso ? "overdue" : "due",
        counts: true,
        // Only the next occurrence can be paid; later ones are projections.
        target:
          date === bill.next_due_date ? { kind: "bill", bill } : undefined,
      });
    }
  }

  for (const plan of plans) {
    const account = accountById.get(plan.account_id ?? "");
    // The card's own due date already includes its instalments.
    const billedByCard = Boolean(
      account?.type === "credit" && account.billing_day && account.due_day
    );
    plan.items.forEach((item, i) => {
      if (isItemPaid(item) || !inMonth(item.due_date)) return;
      events.push({
        key: `item-${item.id}`,
        date: item.due_date,
        kind: "installment",
        title: `${plan.title} (${i + 1}/${plan.items.length})`,
        detail: account?.name,
        amount: Number(item.amount),
        currency: plan.currency,
        direction: "out",
        status: item.due_date < todayIso ? "overdue" : "due",
        counts: !billedByCard,
        target: { kind: "installment", plan, item },
      });
    });
  }

  for (const account of accounts) {
    if (account.type !== "credit") continue;
    const base = {
      title: account.name,
      currency: account.currency,
      direction: "out" as const,
    };
    if (!account.billing_day) {
      if (account.due_day) {
        events.push({
          ...base,
          key: `due-${account.id}`,
          date: dayInMonth(year, month, account.due_day),
          kind: "cardDue",
          amount: null,
          status: "info",
          counts: false,
        });
      }
      continue;
    }

    const statements = createCardStatements(
      account,
      transactions,
      plans,
      todayIso
    );
    const closing = statements.forMonth(year, month)!;
    events.push({
      ...base,
      key: `cutoff-${account.id}`,
      date: closing.cutoff,
      kind: "cutoff",
      amount: closing.phase === "future" ? null : closing.billed,
      status: closing.phase === "open" ? "estimate" : "info",
      counts: false,
    });

    // A due date in this month can belong to this or the previous cutoff.
    for (const s of [statements.forMonth(year, month - 1)!, closing]) {
      if (!s.due || !inMonth(s.due)) continue;
      const payable = s.phase === "current" && s.remaining > 0;
      events.push({
        ...base,
        key: `due-${account.id}-${s.cutoff}`,
        date: s.due,
        kind: "cardDue",
        amount:
          s.phase === "future" ? null : payable ? s.remaining : s.billed,
        status: payable
          ? s.due < todayIso
            ? "overdue"
            : "due"
          : s.phase === "open"
          ? "estimate"
          : s.phase !== "future" && s.billed > 0 && s.remaining === 0
          ? "done"
          : "info",
        counts: payable || (s.phase === "open" && s.remaining > 0),
        target: payable
          ? { kind: "card", account, amount: s.remaining }
          : undefined,
      });
    }
  }

  return events;
}

export interface MonthTotals {
  paid: number;
  received: number;
  toPay: number;
  toReceive: number;
}

export function sumEvents(
  events: CalendarEvent[],
  toBase: (tx: Transaction) => number,
  baseCurrency: string,
  getRate: GetRate
): MonthTotals {
  const totals = { paid: 0, received: 0, toPay: 0, toReceive: 0 };
  for (const e of events) {
    if (e.transaction) {
      if (e.direction === "out") totals.paid += toBase(e.transaction);
      if (e.direction === "in") totals.received += toBase(e.transaction);
    } else if (e.counts && e.amount) {
      const value = e.amount * getRate(e.currency, baseCurrency);
      if (e.direction === "in") totals.toReceive += value;
      else totals.toPay += value;
    }
  }
  return totals;
}

export interface Reminder {
  key: string;
  title: string;
  amount: number;
  currency: string;
  status: BillStatus;
  daysDiff: number;
  target: PayTarget;
}

const REMIND_DAYS = 3;

/** Everything overdue or due within a few days, most urgent first. */
export function buildReminders(input: CalendarInput): Reminder[] {
  const { transactions, bills, plans, accounts, todayIso } = input;
  if (!todayIso) return [];
  const list: Reminder[] = [];

  for (const bill of bills) {
    if (!bill.is_active) continue;
    const { status, daysDiff } = getBillStatus(bill, todayIso);
    if (status === "upcoming") continue;
    list.push({
      key: `bill-${bill.id}`,
      title: bill.title,
      amount: Number(bill.amount),
      currency: bill.currency,
      status,
      daysDiff,
      target: { kind: "bill", bill },
    });
  }

  const add = (date: string, rest: Omit<Reminder, "status" | "daysDiff">) => {
    const daysDiff = diffDays(todayIso, date);
    if (daysDiff > REMIND_DAYS) return;
    const status =
      daysDiff < 0 ? "overdue" : daysDiff === 0 ? "due_today" : "due_soon";
    list.push({ ...rest, status, daysDiff });
  };

  for (const plan of plans) {
    plan.items.forEach((item, i) => {
      if (isItemPaid(item)) return;
      add(item.due_date, {
        key: `item-${item.id}`,
        title: `${plan.title} (${i + 1}/${plan.items.length})`,
        amount: Number(item.amount),
        currency: plan.currency,
        target: { kind: "installment", plan, item },
      });
    });
  }

  for (const account of accounts) {
    if (account.type !== "credit") continue;
    const s = createCardStatements(
      account,
      transactions,
      plans,
      todayIso
    ).current();
    if (!s?.due || s.remaining <= 0) continue;
    add(s.due, {
      key: `card-${account.id}`,
      title: account.name,
      amount: s.remaining,
      currency: account.currency,
      target: { kind: "card", account, amount: s.remaining },
    });
  }

  return list.sort((a, b) => a.daysDiff - b.daysDiff);
}
