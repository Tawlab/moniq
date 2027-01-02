import { afterEach, describe, expect, it, vi } from "vitest";
import { computeBudgetRows, getPeriodRange } from "@/lib/budget";
import { getApproxRate } from "@/lib/currency";
import { getTodayIso, lastMonthKeys } from "@/lib/date";
import { fetchAllRows } from "@/lib/db";
import {
  balanceAtMonthEnds,
  computeBalances,
  groupSplits,
  monthKeysSinceFirst,
  toBaseAmount,
} from "@/lib/ledger";
import {
  buildBillPayment,
  computeNextDueDate,
  dueDaysInMonth,
} from "@/lib/recurring";
import type {
  Account,
  Budget,
  RecurringBill,
  Transaction,
  TransactionSplit,
} from "@/lib/types";
import { parseVoiceTranscript } from "@/lib/voiceParser";

const getRate = (from: string, to: string) =>
  getApproxRate(from, to, { THB: 30, USD: 1, KRW: 1380 });

const account = (o: Partial<Account> = {}) =>
  ({ id: "thb", currency: "THB", initial_balance: 1000, ...o }) as Account;
const tx = (o: Partial<Transaction> = {}) =>
  ({
    id: "t1",
    account_id: "thb",
    to_account_id: null,
    category_id: "food",
    type: "expense",
    amount: 100,
    currency: "THB",
    exchange_rate: 1,
    to_amount: null,
    date: "2027-01-15",
    tags: [],
    ...o,
  }) as Transaction;
const bill = (o: Partial<RecurringBill> = {}) =>
  ({
    id: "b1",
    title: "Hosting",
    type: "expense",
    amount: 10,
    currency: "USD",
    frequency: "monthly",
    interval_value: 1,
    day_of_month: 31,
    next_due_date: "2027-01-31",
    is_active: true,
    ...o,
  }) as RecurringBill;

afterEach(() => vi.useRealTimers());

describe("dates", () => {
  it("uses the local date just after midnight in Thailand", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-31T17:30:00Z")); // 1 Feb, 00:30
    expect(getTodayIso()).toBe("2027-02-01");
  });
  it("lists months across a year boundary", () => {
    expect(lastMonthKeys("2027-01-31", 3)).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
    ]);
  });
});

describe("currency", () => {
  it("keeps six decimals for small rates", () => {
    expect(getRate("KRW", "USD")).toBe(0.000725);
  });
  it("re-converts history recorded in another base currency", () => {
    const old = tx({ currency: "USD", exchange_rate: 35, base_currency: "THB" });
    expect(toBaseAmount(old, "THB", getRate)).toBe(3500);
    expect(toBaseAmount(old, "USD", getRate)).toBe(100);
    const thb = tx({ amount: 300, base_currency: "THB" });
    expect(toBaseAmount(thb, "USD", getRate)).toBeCloseTo(10, 2);
  });
});

describe("ledger", () => {
  const accounts = [
    account(),
    account({ id: "usd", currency: "USD", initial_balance: 0 }),
  ];
  const txs = [
    tx({ id: "a", type: "income", amount: 500, date: "2026-12-10" }),
    tx({
      id: "b",
      type: "transfer",
      amount: 300,
      to_account_id: "usd",
      to_amount: 10,
      date: "2027-01-05",
    }),
  ];
  const balances = computeBalances(accounts, txs, "THB", getRate);

  it("computes cross-currency transfer balances", () => {
    expect(balances.map((a) => a.current_balance)).toEqual([1200, 10]);
    expect(balances[1].base_balance).toBe(300);
  });
  it("rebuilds month-end balances, in total and per account", () => {
    const keys = ["2026-11", "2026-12", "2027-01"];
    expect(balanceAtMonthEnds(keys, balances, txs, "THB", getRate)).toEqual([
      1000, 1500, 1500,
    ]);
    expect(
      balanceAtMonthEnds(keys, [balances[1]], txs, "THB", getRate)
    ).toEqual([0, 0, 300]);
  });
  it("covers every month since the first transaction", () => {
    expect(monthKeysSinceFirst(txs, "2027-02-01")).toEqual([
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });
});

describe("budgets", () => {
  it("finds the current period", () => {
    // 2027-01-15 is a Friday
    expect(getPeriodRange("weekly", "2027-01-15", 25)).toEqual({
      prevStart: "2027-01-04",
      start: "2027-01-11",
      end: "2027-01-18",
    });
    expect(getPeriodRange("monthly", "2027-01-15", 25)).toEqual({
      prevStart: "2026-11-25",
      start: "2026-12-25",
      end: "2027-01-25",
    });
    expect(getPeriodRange("yearly", "2027-01-15", 25).start).toBe("2026-01-25");
  });

  const run = (
    budget: Partial<Budget>,
    transactions: Transaction[],
    splits: TransactionSplit[] = []
  ) =>
    computeBudgetRows({
      budgets: [
        {
          id: "b",
          category_id: "food",
          amount: 1000,
          currency: "THB",
          period: "monthly",
          rollover: false,
          ...budget,
        } as Budget,
      ],
      transactions,
      splits: groupSplits(splits),
      baseCurrency: "THB",
      getRate,
      todayIso: "2027-01-15",
      startDay: 1,
    })[0];

  it("counts only the budget's own period", () => {
    const txs = [
      tx({ id: "1", date: "2027-01-14" }),
      tx({ id: "2", date: "2027-01-02" }),
      tx({ id: "3", date: "2026-12-31" }),
    ];
    expect(run({ period: "weekly" }, txs).spent).toBe(100);
    expect(run({ period: "monthly" }, txs).spent).toBe(200);
    expect(run({ period: "monthly", rollover: true }, txs).effectiveLimit).toBe(
      1900
    );
  });
  it("splits a transaction between its categories", () => {
    const splits = [
      { id: "s1", transaction_id: "t1", category_id: "food", amount: 30 },
      { id: "s2", transaction_id: "t1", category_id: "home", amount: 70 },
    ] as TransactionSplit[];
    expect(run({}, [tx()], splits).spent).toBeCloseTo(30);
    expect(
      run({ category_id: "home" }, [tx()], splits).spent
    ).toBeCloseTo(70);
  });
  it("converts a budget in another currency", () => {
    expect(run({ amount: 10, currency: "USD" }, []).effectiveLimit).toBe(300);
  });
});

describe("recurring bills", () => {
  it("pays in the account's currency", () => {
    const pay = buildBillPayment(bill(), account(), "THB", getRate, "2027-01-31");
    expect(pay).toMatchObject({
      amount: 300,
      currency: "THB",
      exchange_rate: 1,
    });
  });
  it("returns to day 31 after a short month", () => {
    const feb = computeNextDueDate(bill());
    expect(feb).toBe("2027-02-28");
    expect(computeNextDueDate({ ...bill(), next_due_date: feb })).toBe(
      "2027-03-31"
    );
  });
  it("shows a quarterly bill only in the months it is due", () => {
    const quarterly = bill({ interval_value: 3 });
    const months = [0, 1, 2, 3].map((m) => dueDaysInMonth(quarterly, 2027, m));
    expect(months).toEqual([[31], [], [], [30]]);
  });
  it("places weekly bills on the right days years ahead", () => {
    const weekly = bill({ frequency: "weekly", next_due_date: "2027-01-01" });
    expect(dueDaysInMonth(weekly, 2027, 0)).toEqual([1, 8, 15, 22, 29]);
    for (const d of dueDaysInMonth(weekly, 2035, 5)) {
      expect(new Date(2035, 5, d).getDay()).toBe(5);
    }
  });
});

describe("voice amounts", () => {
  it.each([
    ["200 KFC", 200],
    ["150 McDonald", 150],
    ["500k", 500000],
    ["1.5K baht", 1500],
    ["กาแฟ 2 พัน", 2000],
    ["กาแฟ 60 บาท", 60],
  ])("%s", (text, amount) => {
    expect(parseVoiceTranscript(text, [], []).amount).toBe(amount);
  });
});

describe("fetchAllRows", () => {
  const source = Array.from({ length: 2500 }, (_, i) => i);
  it("reads past the API's row limit", async () => {
    const rows = await fetchAllRows<number>(async (from, to) => ({
      data: source.slice(from, Math.min(to + 1, from + 1000)),
      error: null,
      count: source.length,
    }));
    expect(rows).toEqual(source);
  });
  it("reports errors instead of returning partial data", async () => {
    await expect(
      fetchAllRows(async (from) =>
        from === 0
          ? { data: source.slice(0, 1000), error: null, count: 2500 }
          : { data: null, error: new Error("offline"), count: null }
      )
    ).rejects.toThrow("offline");
  });
});
