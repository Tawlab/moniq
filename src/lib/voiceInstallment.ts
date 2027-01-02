import { addDays, dayInMonth, nextDayOfMonth, parseIsoDate } from "@/lib/date";
import { computeSchedule, MAX_INSTALLMENTS, type SolveFor } from "@/lib/installment";
import type { AccountWithBalance, Category, InterestType } from "@/lib/types";
import { findDate, normalizeNumbers } from "@/lib/voiceNumbers";
import {
  findMerchant,
  matchAccountsInOrder,
  matchCategory,
  stripAccountAndCardNumbers,
} from "@/lib/voiceParser";

export interface DraftRow {
  pct: number | null;
  amount: number | null;
  date: string | null;
}

/** Starting values for the instalment form; null means "not known". */
export interface InstallmentDraft {
  title: string;
  accountId: string | null;
  categoryId: string | null;
  principal: number | null;
  count: number | null;
  per: number | null;
  solveFor: SolveFor;
  interestType: InterestType;
  rate: number | null;
  firstDate: string | null;
  /** 31 when every instalment falls on the last day of its month. */
  anchorDay: number | null;
  paidCount: number;
  /** Set when instalments were described one by one. */
  rows: DraftRow[] | null;
  /** The price, count and instalment that were said do not agree. */
  mismatch: boolean;
  transcript: string;
}

const TRIGGER =
  /(?<!พัก)ผ่อน(?!คลาย|ปรน|ผัน)|แบ่ง(?:จ่าย|ชำระ)|งวด|instal?lments?/i;
const ONE_TIME = /จ่ายครั้งเดียว|ครั้งเดียวจบ|ไม่ผ่อน|จ่ายเต็ม(?:จำนวน)?|one[- ]?time/i;
const NUM = "(\\d+(?:\\.\\d+)?)";

/** True when the text describes paying in instalments. */
export const isInstallmentText = (text: string) =>
  TRIGGER.test(text) && !ONE_TIME.test(text);

/**
 * Reads an instalment plan from speech by looking for key words next to
 * figures. Each recognised phrase is removed so its figures are used once.
 */
export function parseInstallmentTranscript(
  transcript: string,
  accounts: AccountWithBalance[],
  categories: Category[],
  todayIso: string
): InstallmentDraft | null {
  if (!isInstallmentText(transcript)) return null;

  const lower = transcript.toLowerCase();
  let text = normalizeNumbers(stripAccountAndCardNumbers(lower, accounts));
  const full = text;
  const take = (pattern: RegExp): RegExpMatchArray | null => {
    const m = text.match(pattern);
    if (m) text = text.replace(m[0], " | ");
    return m;
  };

  // Interest, before other percentages
  let interestType: InterestType = "none";
  let rate: number | null = null;
  const interest = take(
    new RegExp(
      `(?:ดอกเบี้ย|ดอก|interest)\\s*(?:คงที่|ร้อยละ|เดือนละ|ปีละ)?\\s*${NUM}\\s*%?\\s*(?:(?:ต่อ|/)\\s*(เดือน|ปี))?`
    )
  );
  if (interest && Number(interest[1]) > 0) {
    rate = Number(interest[1]);
    const yearly =
      interest[2] === "ปี" ||
      interest[0].includes("ปีละ") ||
      // No unit given: nobody charges more than 5% a month
      (!interest[2] && !interest[0].includes("เดือนละ") && rate > 5);
    interestType = yearly ? "effective" : "flat";
  }
  take(/(?<![\d.])0\s*%|(?:ไม่มี|ไม่เสีย|ปลอด)ดอก(?:เบี้ย)?/);

  const paid = take(
    /(?:จ่าย|ผ่อน|ชำระ)\s*(?:ไป|มา)?\s*แล้ว\s*(\d+)\s*(?:งวด|เดือน|ครั้ง)/
  );

  // Repeating due day and starting month
  let firstDate: string | null = null;
  let anchorDay: number | null = null;
  const everyEnd = take(/ทุก\s*ๆ?\s*สิ้นเดือน/);
  const everyDay = everyEnd
    ? null
    : take(/ทุก\s*ๆ?\s*(?:เดือน\s*)?วันที่\s*(\d{1,2})(?:\s*ของ\s*(?:ทุก)?เดือน)?/);
  const repeatDay = everyEnd ? 31 : everyDay ? Number(everyDay[1]) : null;

  const count = take(
    /(?<!(?:วันที่|งวดที่|งวด)\s*)(?<![\d.])(\d{1,3})\s*(?:งวด(?!ที่|ละ)|เดือน(?!ละ|หน้า|นี้)|ครั้ง(?!ละ)|months?|instal?lments?|payments?)/
  );
  const per =
    take(new RegExp(`(?:งวดละ|เดือนละ|ครั้งละ)\\s*${NUM}`)) ??
    take(
      new RegExp(
        `${NUM}\\s*(?:บาท|baht)?\\s*(?:ต่อ|/|per|a)\\s*(?:เดือน|งวด|month)`
      )
    );

  const rows = readRows(text, todayIso);
  if (rows) {
    text = rows.rest;
  } else {
    const start = findDate(text, todayIso);
    if (start) {
      text = text.replace(start.match, " | ");
      firstDate = start.date;
      if (start.endOfMonth) anchorDay = 31;
    }
    if (repeatDay !== null) {
      if (firstDate) {
        // "เริ่มเดือนหน้า ทุกวันที่ 5": that month, on the repeating day
        const d = parseIsoDate(firstDate);
        firstDate = dayInMonth(d.getFullYear(), d.getMonth(), repeatDay);
      } else {
        firstDate = nextDayOfMonth(todayIso, repeatDay);
      }
      if (repeatDay > 28) anchorDay = repeatDay;
    }
  }

  // Price: a labelled figure, otherwise the largest one left
  const labelled = text.match(
    new RegExp(
      `(?:ราคา(?:เต็ม)?|ทั้งหมด|ยอดรวม|ยอด|รวม|จำนวนเงิน|จำนวน|เป็นเงิน|total|price)\\s*${NUM}(?!\\s*%)`
    )
  );
  const loose = [...text.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)(?!\d|\s*%)/g)].map(
    (m) => Number(m[1])
  );
  const principalRaw = labelled ? Number(labelled[1]) : Math.max(0, ...loose);
  const rowSum = rows?.rows.every((r) => r.amount !== null)
    ? rows.rows.reduce((s, r) => s + (r.amount ?? 0), 0)
    : 0;
  const principal = principalRaw || rowSum || null;

  const countValue = clampCount(
    Math.max(count ? Number(count[1]) : 0, rows?.rows.length ?? 0)
  );
  const perValue = per ? Number(per[1]) : null;
  const solveFor: SolveFor =
    perValue === null || (principal !== null && countValue !== null)
      ? "per"
      : principal === null
      ? "principal"
      : "count";

  let mismatch = false;
  if (principal !== null && countValue !== null && perValue !== null) {
    const expected = computeSchedule({
      solveFor: "per",
      principal,
      count: countValue,
      per: 0,
      interestType,
      rate: rate ?? 0,
    });
    mismatch = !expected || Math.abs(expected.per - perValue) > 1;
  }

  const draftRows = rows?.rows ?? null;
  while (draftRows && countValue !== null && draftRows.length < countValue) {
    draftRows.push({ pct: null, amount: null, date: null });
  }

  return {
    title: readTitle(full) ?? findMerchant(lower) ?? "",
    accountId: matchAccountsInOrder(lower, accounts)[0] ?? null,
    categoryId: matchCategory(lower, categories, "expense"),
    principal,
    count: countValue,
    per: perValue,
    solveFor,
    interestType,
    rate,
    firstDate,
    anchorDay,
    paidCount: paid ? Number(paid[1]) : 0,
    rows: draftRows,
    mismatch,
    transcript,
  };
}

const clampCount = (n: number) =>
  n >= 1 ? Math.min(Math.floor(n), MAX_INSTALLMENTS) : null;

/** What is being paid for: the words after "ผ่อน", or else "ค่า" or "ซื้อ". */
function readTitle(text: string): string | null {
  const stop =
    "\\d|ราคา|ทั้งหมด|ยอด|รวม|งวด|เดือน|แบบ|ผ่าน|ด้วย|บัตร|แบ่ง|ไม่มี|ดอก|จ่าย|ชำระ|เริ่ม|ทุก|กับ|โอน";
  for (const lead of ["(?<!พัก)ผ่อน(?:จ่าย|ชำระ)?\\s*(?:ค่า)?", "(?:ค่า|ซื้อ)"]) {
    const m = text.match(new RegExp(`${lead}\\s*([^|]+?)\\s*(?=${stop}|$)`));
    const title = m?.[1].trim() ?? "";
    if (
      title.length >= 2 &&
      title.length <= 40 &&
      !new RegExp(`^(?:${stop}|มา|ไป|แล้ว)`).test(title)
    ) {
      return title;
    }
  }
  return null;
}

/** Instalments described one by one: "งวดแรก 40% วันที่ 5 งวดสอง 30% ...". */
function readRows(
  text: string,
  todayIso: string
): { rows: DraftRow[]; rest: string } | null {
  const markers = [
    ...text.matchAll(/งวด\s*(?:ที่)?\s*(?:แรก|สุดท้าย|\d{1,2}(?![\d.]|\s*%))/g),
  ].map((m) => ({ start: m.index, end: m.index + m[0].length }));
  const percents = [...text.matchAll(/\d+(?:\.\d+)?\s*%/g)].map((m) => ({
    start: m.index,
    end: m.index,
  }));
  const starts =
    markers.length >= 2 && markers.length >= percents.length
      ? markers
      : percents.length >= 2
      ? percents
      : null;
  if (!starts) return null;

  let from = todayIso;
  const rows = starts.map((s, i): DraftRow => {
    let part = text.slice(s.end, starts[i + 1]?.start ?? text.length);
    const pct = part.match(/(\d+(?:\.\d+)?)\s*%/);
    if (pct) part = part.replace(pct[0], " ");
    const found = findDate(part, todayIso, from);
    if (found) {
      part = part.replace(found.match, " ");
      from = addDays(found.date, 1);
    }
    const amount = pct ? null : part.match(/(\d{2,}(?:\.\d+)?)/);
    return {
      pct: pct ? Number(pct[1]) : null,
      amount: amount ? Number(amount[1]) : null,
      date: found?.date ?? null,
    };
  });
  if (rows.every((r) => r.pct === null && r.amount === null && !r.date)) {
    return null;
  }

  // A price can follow the last row ("... งวด 3 30% ราคา 10000")
  const tail = text.slice(starts[starts.length - 1].end);
  const price = tail.match(/(?:ราคา|ทั้งหมด|ยอดรวม|ยอด|รวม)\s*\d.*/);
  return {
    rows,
    rest: `${text.slice(0, starts[0].start)} ${price?.[0] ?? ""}`,
  };
}
