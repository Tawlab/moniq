import {
  addDays,
  dayInMonth,
  nextDayOfMonth,
  parseIsoDate,
  toIsoDate,
} from "@/lib/date";

const DIGITS: Record<string, number> = {
  ศูนย์: 0, หนึ่ง: 1, เอ็ด: 1, สอง: 2, ยี่: 2, สาม: 3, สี่: 4,
  ห้า: 5, หก: 6, เจ็ด: 7, แปด: 8, เก้า: 9,
};
const SCALES: Record<string, number> = {
  สิบ: 10, ร้อย: 100, พัน: 1000, หมื่น: 10000, แสน: 100000, ล้าน: 1000000,
};
const D = Object.keys(DIGITS).join("|");
const S = "สิบ|ร้อย|พัน(?!ธ)|หมื่น|แสน|ล้าน";
const NUM = "\\d+(?:\\.\\d+)?";

/** Evaluates tokens; "สองสามสิบ" is two numbers, 2 and 30. */
function evaluate(tokens: string[]): number[] {
  const out: number[] = [];
  let total = 0;
  let digit: number | null = null;
  let started = false;
  const flush = () => {
    if (started) out.push(total + (digit ?? 0));
    total = 0;
    digit = null;
    started = false;
  };
  for (const token of tokens) {
    const scale = SCALES[token];
    if (scale === undefined) {
      if (digit !== null) flush();
      digit = DIGITS[token] ?? Number(token);
    } else if (scale === 1000000 && total > 0) {
      total = (total + (digit ?? 0)) * scale;
      digit = null;
    } else {
      total += (digit ?? 1) * scale;
      digit = null;
    }
    started = true;
  }
  flush();
  return out;
}

// How many figures may lead each scale: "2 พัน", "150 ล้าน", but "12000 สิบงวด"
// is a price followed by a count
const LED =
  "(?<![\\d.])(?:\\d(?:\\.\\d+)?\\s*(?:สิบ|ร้อย|พัน(?!ธ))|\\d{1,2}(?:\\.\\d+)?\\s*(?:หมื่น|แสน)|\\d{1,3}(?:\\.\\d+)?\\s*ล้าน)";
const DIGIT_LED = new RegExp(
  `${LED}(?:\\s*(?:${LED}|(?:${D})(?:${S})))*`,
  "g"
);
const WORD_RUN = new RegExp(`(?:${D}|${S})+`, "g");
const TOKEN = new RegExp(`${NUM}|${D}|${S}`, "g");
const UNIT_AFTER = /^\s*(?:งวด|เดือน|บาท|ครั้ง|%)/;
const LABEL_BEFORE =
  /(?:งวดที่|งวด|วันที่|งวดละ|เดือนละ|ครั้งละ|ดอกเบี้ย|ดอก)\s*$/;

/**
 * Rewrites Thai digits, number words and "%" as plain figures. A lone number
 * word is only converted next to a unit, as it may be part of another word
 * ("เก้าอี้", "ห้าง").
 */
export function normalizeNumbers(text: string): string {
  return text
    .replace(/[๐-๙]/g, (c) => String(c.charCodeAt(0) - 0x0e50))
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/\s*(?:เปอร์เซ็นต์|เปอร์เซนต์|เปอร์เซ็น|เปอร์เซน|percent)/gi, "%")
    .replace(DIGIT_LED, (m) => evaluate(m.match(TOKEN) ?? []).join(" "))
    .replace(WORD_RUN, (m, offset: number, whole: string) => {
      const tokens = m.match(TOKEN) ?? [];
      const isNumber =
        tokens.length > 1 ||
        UNIT_AFTER.test(whole.slice(offset + m.length)) ||
        LABEL_BEFORE.test(whole.slice(0, offset));
      return isNumber ? ` ${evaluate(tokens).join(" ")} ` : m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

const MONTHS = [
  "มกรา(?:คม)?|ม\\.?ค\\.",
  "กุมภา(?:พันธ์)?|ก\\.?พ\\.",
  "มีนา(?:คม)?|มี\\.?ค\\.",
  "เมษา(?:ยน)?|เม\\.?ย\\.",
  "พฤษภา(?:คม)?|พ\\.?ค\\.",
  "มิถุนา(?:ยน)?|มิ\\.?ย\\.",
  "กรกฎา(?:คม)?|ก\\.?ค\\.",
  "สิงหา(?:คม)?|ส\\.?ค\\.",
  "กันยา(?:ยน)?|ก\\.?ย\\.",
  "ตุลา(?:คม)?|ต\\.?ค\\.",
  "พฤศจิกา(?:ยน)?|พ\\.?ย\\.",
  "ธันวา(?:คม)?|ธ\\.?ค\\.",
];
const MONTH = `(?:เดือน)?\\s*(${MONTHS.join("|")})`;
const YEAR = "(?:\\s*(?:ปี|พ\\.?ศ\\.?)?\\s*(\\d{4}|\\d{2})(?!\\d|\\s*(?:%|บาท|งวด)))?";
const DAY_MONTH = new RegExp(`(?:วันที่)?\\s*(\\d{1,2})\\s*${MONTH}${YEAR}`);
const END_OF_MONTH = new RegExp(
  `สิ้นเดือน(?:\\s*(หน้า|นี้)|\\s*${MONTH}${YEAR})?`
);

export interface FoundDate {
  date: string;
  /** True when it means the last day of a month. */
  endOfMonth: boolean;
  /** The matched text, so that its figures are not read as money. */
  match: string;
}

const toYear = (raw: string | undefined): number | null => {
  if (!raw) return null;
  const n = Number(raw);
  if (raw.length === 2) return n + 2500 - 543;
  return n > 2400 ? n - 543 : n;
};
const monthIndex = (raw: string) =>
  MONTHS.findIndex((m) => new RegExp(`^(?:${m})$`).test(raw));

/**
 * Finds a date in normalised Thai text. Dates without a month or year mean the
 * first such date on or after `fromIso`; "next month" is relative to today.
 */
export function findDate(
  text: string,
  todayIso: string,
  fromIso = todayIso
): FoundDate | null {
  const today = parseIsoDate(todayIso);
  const inMonth = (m: number, day: number, year: number | null) => {
    if (year !== null) return dayInMonth(year, m, day);
    const from = parseIsoDate(fromIso).getFullYear();
    const date = dayInMonth(from, m, day);
    return date >= fromIso ? date : dayInMonth(from + 1, m, day);
  };
  const monthFromNow = (offset: number, day: number) =>
    dayInMonth(today.getFullYear(), today.getMonth() + offset, day);

  const end = text.match(END_OF_MONTH);
  if (end) {
    const date = end[2]
      ? inMonth(monthIndex(end[2]), 31, toYear(end[3]))
      : end[1]
      ? monthFromNow(end[1] === "หน้า" ? 1 : 0, 31)
      : nextDayOfMonth(fromIso, 31);
    return { date, endOfMonth: true, match: end[0] };
  }

  const named = text.match(DAY_MONTH);
  if (named && Number(named[1]) >= 1 && Number(named[1]) <= 31) {
    return {
      date: inMonth(monthIndex(named[2]), Number(named[1]), toYear(named[3])),
      endOfMonth: false,
      match: named[0],
    };
  }

  const slash = text.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?/);
  if (slash && Number(slash[2]) >= 1 && Number(slash[2]) <= 12) {
    return {
      date: inMonth(Number(slash[2]) - 1, Number(slash[1]), toYear(slash[3])),
      endOfMonth: false,
      match: slash[0],
    };
  }

  const day = text.match(
    /วันที่\s*(\d{1,2})(?!\d)(?:\s*(?:ของ)?\s*เดือน\s*(หน้า|นี้))?/
  );
  if (day && Number(day[1]) >= 1 && Number(day[1]) <= 31) {
    const n = Number(day[1]);
    return {
      date: day[2]
        ? monthFromNow(day[2] === "หน้า" ? 1 : 0, n)
        : nextDayOfMonth(fromIso, n),
      endOfMonth: false,
      match: day[0],
    };
  }

  const relative = text.match(/มะรืน(?:นี้)?|พรุ่งนี้|วันนี้|เดือนหน้า/);
  if (relative) {
    const word = relative[0];
    const date = word.startsWith("มะรืน")
      ? addDays(todayIso, 2)
      : word === "พรุ่งนี้"
      ? addDays(todayIso, 1)
      : word === "วันนี้"
      ? toIsoDate(today)
      : monthFromNow(1, today.getDate());
    return { date, endOfMonth: false, match: word };
  }
  return null;
}
