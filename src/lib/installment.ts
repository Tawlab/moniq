import { dayInMonth, parseIsoDate } from "@/lib/date";
import type { TransactionInput } from "@/lib/db";
import type { GetRate } from "@/lib/ledger";
import type {
  Account,
  InstallmentItem,
  InstallmentPlan,
  InterestType,
} from "@/lib/types";

export const MAX_INSTALLMENTS = 360;

/** Which of the three figures is worked out from the other two. */
export type SolveFor = "per" | "principal" | "count";

export interface ScheduleInput {
  solveFor: SolveFor;
  principal: number;
  count: number;
  per: number;
  interestType: InterestType;
  /** flat: % per month; effective: % per year. */
  rate: number;
}

export interface Schedule {
  principal: number;
  count: number;
  /** The regular instalment; the last one may differ. */
  per: number;
  amounts: number[];
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Returns null when the figures are missing or can never be paid off. */
export function computeSchedule(input: ScheduleInput): Schedule | null {
  const { solveFor, interestType } = input;
  const rate = interestType === "none" ? 0 : Math.max(0, input.rate || 0);
  const flat = interestType === "flat" ? rate / 100 : 0;
  const monthly = interestType === "effective" ? rate / 1200 : 0;

  let { principal, count, per } = input;
  count = Math.floor(count);
  if (solveFor !== "principal" && !(principal > 0)) return null;
  if (solveFor !== "count" && !(count >= 1)) return null;
  if (solveFor !== "per" && !(per > 0)) return null;

  if (solveFor === "count") {
    if (per <= principal * (flat + monthly)) return null;
    const exact = monthly
      ? -Math.log(1 - (principal * monthly) / per) / Math.log(1 + monthly)
      : principal / (per - principal * flat);
    count = Math.max(1, Math.ceil(exact - 1e-9));
  }
  if (count > MAX_INSTALLMENTS) return null;

  if (solveFor === "principal") {
    principal = round2(
      monthly
        ? (per * (1 - (1 + monthly) ** -count)) / monthly
        : (per * count) / (1 + flat * count)
    );
    per = round2(per);
    return { principal, count, per, amounts: Array(count).fill(per) };
  }

  if (solveFor === "per") {
    per = monthly
      ? (principal * monthly) / (1 - (1 + monthly) ** -count)
      : principal / count + principal * flat;
  }
  per = round2(per);

  // The last instalment settles whatever rounding leaves over.
  let last: number;
  if (monthly) {
    let balance = principal;
    for (let i = 1; i < count; i++) balance = balance * (1 + monthly) - per;
    last = round2(balance * (1 + monthly));
  } else {
    const total = round2(principal * (1 + flat * count));
    last = round2(total - per * (count - 1));
  }
  if (!(last > 0)) return null;
  return {
    principal,
    count,
    per,
    amounts: [...Array(count - 1).fill(per), last],
  };
}

/** Monthly due dates. `anchorDay` 31 means the last day of every month. */
export function monthlyDates(
  firstIso: string,
  count: number,
  anchorDay?: number | null
): string[] {
  if (!firstIso) return Array(count).fill("");
  const first = parseIsoDate(firstIso);
  return Array.from({ length: count }, (_, i) =>
    dayInMonth(
      first.getFullYear(),
      first.getMonth() + i,
      anchorDay ?? first.getDate()
    )
  );
}

/** Amounts for rows given as percentages of the price, or as plain amounts. */
export function resolveRowAmounts(
  rows: { amount: string; pct: string | null }[],
  principal: number
): number[] {
  const amounts = rows.map((r) =>
    round2(
      r.pct !== null
        ? ((principal || 0) * (Number(r.pct) || 0)) / 100
        : Number(r.amount) || 0
    )
  );
  const pctTotal = rows.reduce((s, r) => s + (Number(r.pct) || 0), 0);
  if (rows.every((r) => r.pct !== null) && Math.abs(pctTotal - 100) < 1e-6) {
    const others = amounts.slice(0, -1).reduce((s, a) => s + a, 0);
    amounts[amounts.length - 1] = round2((principal || 0) - others);
  }
  return amounts;
}

export const isItemPaid = (item: InstallmentItem) =>
  item.transaction_id !== null || item.paid_before;

export interface PlanWithItems extends InstallmentPlan {
  /** In due-date order. */
  items: InstallmentItem[];
}

export function joinPlans(
  plans: InstallmentPlan[],
  items: InstallmentItem[]
): PlanWithItems[] {
  const byPlan = new Map<string, InstallmentItem[]>();
  for (const item of items) {
    const list = byPlan.get(item.plan_id);
    if (list) list.push(item);
    else byPlan.set(item.plan_id, [item]);
  }
  return plans.map((plan) => ({
    ...plan,
    items: (byPlan.get(plan.id) ?? []).sort(
      (a, b) =>
        a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id)
    ),
  }));
}

/** The expense that pays one instalment. */
export function buildInstallmentPayment(
  plan: PlanWithItems,
  item: InstallmentItem,
  account: Account,
  baseCurrency: string,
  getRate: GetRate,
  todayIso: string
): TransactionInput {
  const number = plan.items.findIndex((i) => i.id === item.id) + 1;
  // A card instalment belongs to the statement it was due in, even if it is
  // recorded later; anything else leaves the account today.
  const date =
    account.type === "credit" && item.due_date < todayIso
      ? item.due_date
      : todayIso;
  return {
    account_id: account.id,
    to_account_id: null,
    category_id: plan.category_id,
    type: "expense",
    amount: round2(Number(item.amount) * getRate(plan.currency, account.currency)),
    currency: account.currency,
    exchange_rate: getRate(account.currency, baseCurrency),
    base_currency: baseCurrency,
    to_amount: null,
    date,
    payee: plan.title,
    note: `${plan.title} (${number}/${plan.items.length})`,
    tags: ["installment"],
  };
}
