import { describe, expect, it } from "vitest";
import {
  buildMonthEvents,
  buildReminders,
  sumEvents,
  type CalendarInput,
} from "@/lib/calendar";
import { createCardStatements } from "@/lib/cards";
import {
  buildInstallmentPayment,
  computeSchedule,
  joinPlans,
  monthlyDates,
  resolveRowAmounts,
  type ScheduleInput,
} from "@/lib/installment";
import type {
  Account,
  AccountWithBalance,
  InstallmentItem,
  InstallmentPlan,
  RecurringBill,
  Transaction,
} from "@/lib/types";
import { parseInstallmentTranscript } from "@/lib/voiceInstallment";
import { normalizeNumbers } from "@/lib/voiceNumbers";
import { parseVoiceTranscript } from "@/lib/voiceParser";

const sum = (a: number[]) => Math.round(a.reduce((s, n) => s + n, 0) * 100) / 100;
const schedule = (o: Partial<ScheduleInput>) =>
  computeSchedule({
    solveFor: "per",
    principal: 0,
    count: 0,
    per: 0,
    interestType: "none",
    rate: 0,
    ...o,
  });

describe("instalment schedule", () => {
  it("solves each figure from the other two", () => {
    expect(schedule({ principal: 12000, count: 10 })?.per).toBe(1200);
    expect(
      schedule({ solveFor: "principal", count: 10, per: 1200 })?.principal
    ).toBe(12000);
    expect(
      schedule({ solveFor: "count", principal: 10000, per: 3000 })?.amounts
    ).toEqual([3000, 3000, 3000, 1000]);
  });
  it("puts rounding in the last instalment", () => {
    expect(schedule({ principal: 10000, count: 3 })?.amounts).toEqual([
      3333.33, 3333.33, 3333.34,
    ]);
  });
  it.each([
    [3, 3407.33, 10222],
    [6, 1740.67, 10444],
    [10, 1074, 10740],
  ])("charges 0.74%% a month flat over %i months", (count, per, total) => {
    const s = schedule({
      principal: 10000,
      count,
      interestType: "flat",
      rate: 0.74,
    })!;
    expect(s.per).toBe(per);
    expect(sum(s.amounts)).toBe(total);
  });
  it("pays a reducing balance down to zero", () => {
    const s = schedule({
      principal: 10000,
      count: 12,
      interestType: "effective",
      rate: 16,
    })!;
    let balance = 10000;
    for (const a of s.amounts) balance = balance * (1 + 0.16 / 12) - a;
    expect(Math.abs(balance)).toBeLessThan(0.01);
  });
  it.each(["none", "flat", "effective"] as const)(
    "round-trips count with %s interest",
    (interestType) => {
      const rate = interestType === "flat" ? 0.8 : 15;
      const s = schedule({ principal: 20000, count: 10, interestType, rate })!;
      const back = schedule({
        solveFor: "count",
        principal: 20000,
        per: s.per + 0.01,
        interestType,
        rate,
      })!;
      expect(back.count).toBe(10);
      expect(Math.min(...back.amounts)).toBeGreaterThan(0);
    }
  );
  it("rejects an instalment that never covers the interest", () => {
    expect(
      schedule({
        solveFor: "count",
        principal: 10000,
        per: 50,
        interestType: "flat",
        rate: 0.74,
      })
    ).toBeNull();
  });
  it("keeps month-end dates at month end", () => {
    expect(monthlyDates("2027-02-28", 3, 31)).toEqual([
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ]);
  });
  it("splits a price by percentage without losing satang", () => {
    const rows = ["33.33", "33.33", "33.34"].map((pct) => ({ amount: "", pct }));
    expect(sum(resolveRowAmounts(rows, 1000.01))).toBe(1000.01);
  });
});

const card = {
  id: "card",
  name: "Visa",
  type: "credit",
  currency: "THB",
  initial_balance: 0,
  billing_day: 25,
  due_day: 10,
} as Account;
const bank = {
  id: "bank",
  name: "Bank",
  type: "bank",
  currency: "THB",
  initial_balance: 0,
} as Account;
const tx = (o: Partial<Transaction>) =>
  ({
    id: Math.random().toString(),
    account_id: "card",
    to_account_id: null,
    type: "expense",
    amount: 100,
    currency: "THB",
    exchange_rate: 1,
    to_amount: null,
    ...o,
  }) as Transaction;
const plan = (accountId: string, items: Partial<InstallmentItem>[]) =>
  joinPlans(
    [
      {
        id: "p",
        title: "TV",
        account_id: accountId,
        currency: "THB",
        principal: 3000,
      } as InstallmentPlan,
    ],
    items.map(
      (i, n) =>
        ({
          id: `i${n}`,
          plan_id: "p",
          amount: 1000,
          transaction_id: null,
          paid_before: false,
          ...i,
        }) as InstallmentItem
    )
  );

describe("card statements", () => {
  const txs = [
    tx({ date: "2027-01-25", amount: 1000 }), // on the cutoff: this statement
    tx({ date: "2027-01-26", amount: 500 }), // next statement
    tx({
      date: "2027-02-01",
      type: "transfer",
      account_id: "bank",
      to_account_id: "card",
      amount: 400,
      to_amount: 400,
    }),
  ];
  const s = createCardStatements(card, txs, [], "2027-02-05");

  it("bills up to the cutoff and is due the next month", () => {
    expect(s.current()).toEqual({
      cutoff: "2027-01-25",
      due: "2027-02-10",
      phase: "current",
      billed: 1000,
      remaining: 600,
    });
  });
  it("estimates the open statement without counting the closed one", () => {
    expect(s.forMonth(2027, 1)).toMatchObject({ phase: "open", billed: 500 });
    expect(s.forMonth(2027, 2)).toMatchObject({ phase: "future" });
  });
  it("includes card instalments that are not recorded yet", () => {
    const withPlan = createCardStatements(
      card,
      txs,
      plan("card", [{ due_date: "2027-01-20" }, { due_date: "2027-02-20" }]),
      "2027-02-05"
    );
    expect(withPlan.current()?.billed).toBe(2000);
    expect(withPlan.forMonth(2027, 1)?.billed).toBe(1500);
  });
});

describe("calendar", () => {
  const base: CalendarInput = {
    transactions: [],
    bills: [],
    plans: [],
    accounts: [card, bank],
    todayIso: "2027-02-05",
  };
  const totals = (input: CalendarInput, month: number) =>
    sumEvents(
      buildMonthEvents(input, 2027, month),
      (t) => Number(t.amount),
      "THB",
      () => 1
    );

  it("counts a card instalment once, through the card's due date", () => {
    const items = [{ due_date: "2027-01-20" }];
    expect(totals({ ...base, plans: plan("card", items) }, 1).toPay).toBe(1000);
    expect(totals({ ...base, plans: plan("card", items) }, 0).toPay).toBe(0);
    expect(totals({ ...base, plans: plan("bank", items) }, 0).toPay).toBe(1000);
  });
  it("separates what was paid from what is due", () => {
    const input = {
      ...base,
      transactions: [
        tx({ account_id: "bank", date: "2027-02-01", amount: 70 }),
        tx({
          account_id: "bank",
          to_account_id: "card",
          type: "transfer",
          date: "2027-02-02",
        }),
      ],
      bills: [
        {
          id: "b",
          title: "Net",
          type: "expense",
          amount: 600,
          currency: "THB",
          frequency: "monthly",
          interval_value: 1,
          day_of_month: 20,
          next_due_date: "2027-02-20",
          is_active: true,
          remind_days_before: 3,
        } as RecurringBill,
      ],
    };
    expect(totals(input, 1)).toEqual({
      paid: 70,
      received: 0,
      toPay: 600,
      toReceive: 0,
    });
    const [feb] = buildMonthEvents(input, 2027, 1).filter((e) => e.kind === "bill");
    const [mar] = buildMonthEvents(input, 2027, 2).filter((e) => e.kind === "bill");
    expect(feb.target).toBeDefined();
    expect(mar.target).toBeUndefined();
  });
  it("reminds about cards and instalments, most urgent first", () => {
    const list = buildReminders({
      ...base,
      todayIso: "2027-02-08",
      transactions: [tx({ date: "2027-01-20", amount: 900 })],
      plans: plan("bank", [{ due_date: "2027-02-01" }, { due_date: "2027-03-01" }]),
    });
    expect(list.map((r) => [r.target.kind, r.amount, r.status])).toEqual([
      ["installment", 1000, "overdue"],
      ["card", 900, "due_soon"],
    ]);
  });
  it("dates a late card instalment in its own statement", () => {
    const [p] = plan("card", [{ due_date: "2027-01-20" }]);
    const pay = (a: Account) =>
      buildInstallmentPayment(p, p.items[0], a, "THB", () => 1, "2027-02-05");
    expect(pay(card).date).toBe("2027-01-20");
    expect(pay(bank).date).toBe("2027-02-05");
  });
});

describe("Thai numbers", () => {
  it.each([
    ["หนึ่งหมื่นสองพันบาท", "12000 บาท"],
    ["1 หมื่น 2 พัน", "12000"],
    ["ยี่สิบเอ็ดงวด", "21 งวด"],
    ["๑๒,๐๐๐", "12000"],
    ["งวดสองสามสิบเปอร์เซ็นต์", "งวด 2 30 %"],
    ["เก้าอี้ในห้าง", "เก้าอี้ในห้าง"],
  ])("%s", (input, output) => {
    expect(normalizeNumbers(input)).toBe(output);
  });
});

describe("instalments by voice", () => {
  const accounts = [
    { id: "kbank", name: "กสิกร", type: "bank" },
    { id: "visa", name: "Visa", type: "credit" },
  ] as AccountWithBalance[];
  const parse = (text: string, today = "2027-01-25") =>
    parseInstallmentTranscript(text, accounts, [], today);

  it("reads a custom 40/30/30 plan paid by transfer", () => {
    const d = parse(
      "ต้องจ่าย 10,000 แบบโอน แบ่งจ่าย 3 งวด งวดแรก 40% วันที่ 5 งวดสอง 30% วันที่ 20 งวดสาม 30% สิ้นเดือนหน้า"
    )!;
    expect(d).toMatchObject({ principal: 10000, count: 3, mismatch: false });
    expect(d.rows).toEqual([
      { pct: 40, amount: null, date: "2027-02-05" },
      { pct: 30, amount: null, date: "2027-02-20" },
      { pct: 30, amount: null, date: "2027-02-28" },
    ]);
  });
  it("reads the same plan written as a list", () => {
    const d = parse(
      "จ่าย 10,000 (แบบโอน) แบ่งจ่าย 3 งวด งวด 1 - 40% - 5 กุมภา 2 - 30% 20 มีนา 3 - 30% 15 เมษา 2570"
    )!;
    expect(d.principal).toBe(10000);
    expect(d.rows?.map((r) => [r.pct, r.date])).toEqual([
      [40, "2027-02-05"],
      [30, "2027-03-20"],
      [30, "2027-04-15"],
    ]);
  });
  it("reads rows given as amounts", () => {
    const d = parse(
      "ผ่อนโซฟา 9000 งวดที่ 1 4000 วันที่ 5 งวดที่ 2 3000 วันที่ 5 งวดที่ 3 2000"
    )!;
    expect(d.title).toBe("โซฟา");
    expect(d.principal).toBe(9000);
    expect(d.count).toBe(3);
    expect(d.rows).toEqual([
      { pct: null, amount: 4000, date: "2027-02-05" },
      { pct: null, amount: 3000, date: "2027-03-05" },
      { pct: null, amount: 2000, date: null },
    ]);
  });
  it.each([
    [
      "ผ่อนมือถือ 12,000 สิบงวด ทุกวันที่ 5",
      { title: "มือถือ", principal: 12000, count: 10, solveFor: "per", firstDate: "2027-02-05" },
    ],
    [
      "ผ่อนทีวีเดือนละ 1,500 หกงวด ผ่านกสิกร",
      { title: "ทีวี", per: 1500, count: 6, principal: null, solveFor: "principal", accountId: "kbank" },
    ],
    [
      "ผ่อนตู้เย็นราคาหนึ่งหมื่นบาท งวดละสามพัน",
      { title: "ตู้เย็น", principal: 10000, per: 3000, count: null, solveFor: "count" },
    ],
    [
      "ผ่อนโน้ตบุ๊ก 20000 10 เดือน ดอกเบี้ย 0.74% ต่อเดือน เริ่มเดือนหน้า",
      { principal: 20000, count: 10, interestType: "flat", rate: 0.74, firstDate: "2027-02-25" },
    ],
    [
      "ผ่อน iphone 16 ราคา 30000 0% 10 งวด จ่ายไปแล้ว 3 งวด ทุกสิ้นเดือน",
      { title: "iphone", principal: 30000, count: 10, interestType: "none", paidCount: 3, firstDate: "2027-01-31", anchorDay: 31 },
    ],
    [
      "จ่ายค่าโซฟา 10,000 แบบโอน แบ่งจ่าย 3 งวด",
      { title: "โซฟา", principal: 10000, count: 3 },
    ],
    [
      "ผ่อนรถ 100000 ดอกเบี้ย 15% ต่อปี 24 งวด",
      { principal: 100000, count: 24, interestType: "effective", rate: 15 },
    ],
  ])("%s", (text, expected) => {
    expect(parse(text)).toMatchObject(expected);
  });
  it("flags figures that do not agree", () => {
    expect(parse("ผ่อนพัดลม 12000 10 งวด งวดละ 1500")?.mismatch).toBe(true);
    expect(parse("ผ่อนพัดลม 12000 10 งวด งวดละ 1200")?.mismatch).toBe(false);
  });
  it.each([
    "นวดผ่อนคลาย 500",
    "ที่พักผ่อน 1200 บาท",
    "จ่ายค่าทีวี 9000 จ่ายครั้งเดียว ไม่ผ่อน",
    "กาแฟ 60 บาท",
  ])("leaves one-time payments alone: %s", (text) => {
    expect(parse(text)).toBeNull();
  });
  it("treats โอน as a payment method only when it is one", () => {
    const type = (text: string) => parseVoiceTranscript(text, [], []).type;
    expect(type("จ่ายค่าข้าว 100 แบบโอน")).toBe("expense");
    expect(type("โอนเงิน 500 จากกสิกรไปกรุงไทย")).toBe("transfer");
  });
});
