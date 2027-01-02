import { lastMonthKeys } from "@/lib/date";
import type {
  Account,
  AccountWithBalance,
  Transaction,
  TransactionSplit,
} from "@/lib/types";

/** Units of `to` per one unit of `from`. */
export type GetRate = (from: string, to: string) => number;
export type SplitsByTx = Map<string, TransactionSplit[]>;

/** A transaction's amount in the user's current base currency. */
export function toBaseAmount(
  tx: Transaction,
  baseCurrency: string,
  getRate: GetRate
): number {
  const amount = Number(tx.amount) || 0;
  if (tx.currency === baseCurrency) return amount;
  // exchange_rate converts to the base currency in use when it was recorded.
  // Rows without base_currency predate that column: treat them as current.
  if (!tx.base_currency || tx.base_currency === baseCurrency) {
    return amount * (Number(tx.exchange_rate) || 1);
  }
  return amount * getRate(tx.currency, baseCurrency);
}

export function groupSplits(splits: TransactionSplit[]): SplitsByTx {
  const map: SplitsByTx = new Map();
  for (const s of splits) {
    const list = map.get(s.transaction_id);
    if (list) list.push(s);
    else map.set(s.transaction_id, [s]);
  }
  return map;
}

/** Share (0..1) of a transaction belonging to each category. */
export function categoryShares(
  tx: Transaction,
  splits: SplitsByTx
): { categoryId: string | null; share: number }[] {
  const rows = splits.get(tx.id);
  const total = rows?.reduce((s, r) => s + Number(r.amount), 0) ?? 0;
  if (!rows || total <= 0) return [{ categoryId: tx.category_id, share: 1 }];
  return rows.map((r) => ({
    categoryId: r.category_id,
    share: Number(r.amount) / total,
  }));
}

/** Balance changes caused by a transaction, each in its account's currency. */
export function accountDeltas(
  tx: Transaction
): { accountId: string; delta: number }[] {
  const amount = Number(tx.amount) || 0;
  if (tx.type === "income") return [{ accountId: tx.account_id, delta: amount }];
  const out = [{ accountId: tx.account_id, delta: -amount }];
  if (tx.type === "transfer" && tx.to_account_id) {
    out.push({
      accountId: tx.to_account_id,
      delta: tx.to_amount != null ? Number(tx.to_amount) : amount,
    });
  }
  return out;
}

export function computeBalances(
  accounts: Account[],
  transactions: Transaction[],
  baseCurrency: string,
  getRate: GetRate
): AccountWithBalance[] {
  const deltas = new Map<string, number>();
  for (const tx of transactions) {
    for (const { accountId, delta } of accountDeltas(tx)) {
      deltas.set(accountId, (deltas.get(accountId) || 0) + delta);
    }
  }
  return accounts.map((acc) => {
    const current =
      (Number(acc.initial_balance) || 0) + (deltas.get(acc.id) || 0);
    return {
      ...acc,
      current_balance: current,
      base_balance: current * getRate(acc.currency, baseCurrency),
    };
  });
}

/** Combined balance of `accounts` at the end of each month, at today's rates. */
export function balanceAtMonthEnds(
  monthKeys: string[],
  accounts: AccountWithBalance[],
  transactions: Transaction[],
  baseCurrency: string,
  getRate: GetRate
): number[] {
  const rates = new Map(
    accounts.map((a) => [a.id, getRate(a.currency, baseCurrency)])
  );
  const current = accounts.reduce((s, a) => s + a.base_balance, 0);
  const changeByMonth = new Map<string, number>();
  for (const tx of transactions) {
    const key = tx.date.slice(0, 7);
    for (const { accountId, delta } of accountDeltas(tx)) {
      const rate = rates.get(accountId);
      if (rate === undefined) continue;
      changeByMonth.set(key, (changeByMonth.get(key) || 0) + delta * rate);
    }
  }
  return monthKeys.map((key) => {
    let value = current;
    for (const [month, change] of changeByMonth) {
      if (month > key) value -= change;
    }
    return value;
  });
}

/** Month keys from the earliest transaction through today's month. */
export function monthKeysSinceFirst(
  transactions: Transaction[],
  todayIso: string
): string[] {
  let first = todayIso;
  for (const tx of transactions) if (tx.date < first) first = tx.date;
  const [fy, fm] = first.split("-").map(Number);
  const [ty, tm] = todayIso.split("-").map(Number);
  return lastMonthKeys(todayIso, (ty - fy) * 12 + (tm - fm) + 1);
}
