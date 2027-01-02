import { toIsoDate } from "@/lib/date";
import type { AccountWithBalance, Category, TransactionType } from "@/lib/types";

export interface ParsedVoiceTransaction {
  type: TransactionType;
  amount: number | null;
  categoryId: string | null;
  accountId: string | null;
  toAccountId: string | null;
  payee: string | null;
  date: string;
  note: string;
  transcript: string;
}

const INCOME_KEYWORDS = [
  "รายรับ",
  "รับเงิน",
  "ได้รับ",
  "เงินเดือน",
  "โบนัส",
  "ขายได้",
  "กำไร",
  "ปันผล",
  "ค่าจ้าง",
  "income",
  "salary",
  "received",
  "bonus",
  "freelance",
  "dividend",
  "refund",
  "earned",
];

// "โอน" here says how something was paid, not that money moved between accounts
const PAID_BY_TRANSFER =
  /(?:แบบ|ด้วย|โดย|ผ่าน)\s*(?:การ)?\s*โอน(?:เงิน)?|โอนจ่าย|จ่าย(?:เป็น)?โอน|(?:paid?|by)\s+(?:by\s+)?(?:bank\s+)?transfer/gi;

const TRANSFER_KEYWORDS = ["โอนเงิน", "โอนไป", "โอนเข้า", "โอนจาก", "โอน", "transfer"];

const ACCOUNT_ALIAS_GROUPS: string[][] = [
  ["กสิกร", "กสิกรไทย", "เคแบงก์", "เคแบงค์", "kbank", "kasikorn", "k-plus", "kplus"],
  ["ไทยพาณิชย์", "เอสซีบี", "scb"],
  ["กรุงไทย", "เคทีบี", "ktb", "krungthai"],
  ["กรุงเทพ", "บีบีแอล", "bbl", "bangkok bank"],
  ["กรุงศรี", "เบย์", "bay", "krungsri"],
  ["ทีทีบี", "ทหารไทย", "ttb", "tmb"],
  ["ออมสิน", "gsb"],
  ["ยูโอบี", "uob"],
  ["ทรูมันนี่", "ทรูวอลเล็ท", "truemoney", "true wallet"],
  ["เงินสด", "กระเป๋าตัง", "กระเป๋าเงิน", "cash", "wallet"],
  ["บัตรเครดิต", "เครดิต", "credit", "visa", "mastercard"],
  ["ออมทรัพย์", "savings", "saving"],
  ["ลงทุน", "หุ้น", "พอร์ต", "invest", "investment"],
];

const KNOWN_MERCHANTS: { keywords: string[]; display: string }[] = [
  { keywords: ["สตาร์บัค", "starbucks"], display: "Starbucks" },
  { keywords: ["เซเว่น", "7-eleven", "7-11", "711"], display: "7-Eleven" },
  { keywords: ["อเมซอน", "คาเฟ่อเมซอน", "cafe amazon", "amazon"], display: "Cafe Amazon" },
  { keywords: ["แกร็บ", "grab"], display: "Grab" },
  { keywords: ["ไลน์แมน", "line man", "lineman"], display: "LINE MAN" },
  { keywords: ["ช้อปปี้", "shopee"], display: "Shopee" },
  { keywords: ["ลาซาด้า", "lazada"], display: "Lazada" },
  { keywords: ["ปตท", "ptt"], display: "PTT" },
  { keywords: ["บางจาก", "bangchak"], display: "Bangchak" },
  { keywords: ["เชลล์", "shell"], display: "Shell" },
  { keywords: ["โลตัส", "lotus"], display: "Lotus's" },
  { keywords: ["บิ๊กซี", "big c", "bigc"], display: "Big C" },
  { keywords: ["แม็คโคร", "makro"], display: "Makro" },
  { keywords: ["เซ็นทรัล", "central"], display: "Central" },
  { keywords: ["สยาม", "siam"], display: "Siam" },
  { keywords: ["แมคโดนัลด์", "mcdonald"], display: "McDonald's" },
  { keywords: ["เคเอฟซี", "kfc"], display: "KFC" },
  { keywords: ["เนตฟลิกซ์", "เน็ตฟลิกซ์", "netflix"], display: "Netflix" },
  { keywords: ["สปอติฟาย", "spotify"], display: "Spotify" },
  { keywords: ["แอปเปิล", "apple"], display: "Apple" },
];

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  food: [
    "ข้าว",
    "อาหาร",
    "กิน",
    "กาแฟ",
    "ชา",
    "ขนม",
    "ก๋วยเตี๋ยว",
    "ส้มตำ",
    "บุฟเฟ่ต์",
    "สตาร์บัค",
    "อเมซอน",
    "คาเฟ่",
    "น้ำดื่ม",
    "เซเว่น",
    "ไลน์แมน",
    "food",
    "dining",
    "coffee",
    "lunch",
    "dinner",
    "breakfast",
    "starbucks",
    "cafe",
    "restaurant",
    "snack",
    "drink",
  ],
  transport: [
    "น้ำมัน",
    "เติมน้ำมัน",
    "ปตท",
    "บางจาก",
    "เชลล์",
    "รถ",
    "แท็กซี่",
    "แกร็บ",
    "วิน",
    "รถไฟฟ้า",
    "บีทีเอส",
    "เอ็มอาร์ที",
    "ทางด่วน",
    "จอดรถ",
    "ตั๋ว",
    "เดินทาง",
    "transport",
    "gas",
    "fuel",
    "taxi",
    "grab",
    "uber",
    "bts",
    "mrt",
    "parking",
    "toll",
    "flight",
  ],
  housing: [
    "ค่าเช่า",
    "ค่าห้อง",
    "ค่าบ้าน",
    "ค่าไฟ",
    "ค่าน้ำ",
    "ค่าเน็ต",
    "ค่าโทรศัพท์",
    "บิล",
    "คอนโด",
    "ผ่อนบ้าน",
    "เนตฟลิกซ์",
    "เน็ตฟลิกซ์",
    "housing",
    "rent",
    "electric",
    "water",
    "internet",
    "bill",
    "utility",
    "phone",
  ],
  shopping: [
    "ซื้อ",
    "ช้อป",
    "เสื้อ",
    "กางเกง",
    "รองเท้า",
    "กระเป๋า",
    "ช้อปปี้",
    "ลาซาด้า",
    "ห้าง",
    "ของใช้",
    "โลตัส",
    "บิ๊กซี",
    "แม็คโคร",
    "เซ็นทรัล",
    "shopping",
    "shopee",
    "lazada",
    "amazon",
    "clothes",
    "shoes",
    "mall",
  ],
  health: [
    "ยา",
    "หมอ",
    "โรงพยาบาล",
    "คลินิก",
    "หาหมอ",
    "ฟิตเนส",
    "ประกัน",
    "วิตามิน",
    "health",
    "doctor",
    "hospital",
    "pharmacy",
    "medicine",
    "gym",
    "clinic",
  ],
  salary: ["เงินเดือน", "โบนัส", "ค่าจ้าง", "salary", "payroll", "bonus"],
  business: [
    "ขายของ",
    "ขายได้",
    "ลูกค้า",
    "ธุรกิจ",
    "ฟรีแลนซ์",
    "business",
    "client",
    "sales",
    "freelance",
  ],
};

export function stripAccountAndCardNumbers(
  text: string,
  accounts: AccountWithBalance[]
): string {
  let result = text;

  // 1. Strip any explicit card/account number phrases (Thai & EN)
  result = result.replace(
    /(?:เลขบัตรเครดิต|เลขบัตร|บัตรเครดิต|บัตรลงท้าย|ลงท้ายด้วย|ลงท้าย|เลขที่บัญชี|เลขบัญชี|บัญชีเลขที่|บัญชี|card\s*(?:number|no\.?|ending\s*(?:in|with)?)?|ending\s*(?:in|with)|account\s*(?:number|no\.?)?)\s*[:#\-]?\s*\d[\d\s\-]{2,19}/gi,
    " "
  );

  // 2. Strip hyphenated account/card numbers (e.g. 123-4-56789-0 or 4111-2222)
  result = result.replace(/\b\d{2,4}(?:-\d{1,5}){1,4}\b/g, " ");

  // 3. Strip digits matching any of the user's saved account_number (full or last 4 digits)
  for (const acc of accounts) {
    if (!acc.account_number) continue;
    const digitsOnly = acc.account_number.replace(/\D/g, "");
    const candidates = new Set<string>();
    if (digitsOnly.length >= 4) {
      candidates.add(digitsOnly);
      candidates.add(digitsOnly.slice(-4));
    }
    const rawTrimmed = acc.account_number.trim();
    if (rawTrimmed.length >= 4) candidates.add(rawTrimmed);

    for (const cand of candidates) {
      const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      result = result.replace(new RegExp(`(?<!\\d)${escaped}(?!\\d)`, "g"), " ");
    }
  }

  return result;
}

function extractAmount(
  text: string,
  accounts: AccountWithBalance[]
): number | null {
  const sanitized = stripAccountAndCardNumbers(text, accounts).replace(/,/g, "");

  // 1. Number + Thai/EN multiplier (e.g., "2 พัน", "1.5 หมื่น", "500k"), but
  // not the first letter of a word ("200 KFC")
  const multMatch = sanitized.match(
    /(\d+(?:\.\d+)?)\s*(ร้อย|พัน|หมื่น|แสน|ล้าน|[km](?![a-z]))/i
  );
  if (multMatch) {
    const base = parseFloat(multMatch[1]);
    const unit = multMatch[2].toLowerCase();
    const factors: Record<string, number> = {
      ร้อย: 100,
      พัน: 1000,
      หมื่น: 10000,
      แสน: 100000,
      ล้าน: 1000000,
      k: 1000,
      m: 1000000,
    };
    return base * (factors[unit] || 1);
  }

  // 2. Number right next to currency / price keywords (highest precision)
  const currencyAfter = sanitized.match(
    /(\d+(?:\.\d+)?)\s*(?:บาท|บ\.|ดอลลาร์|ดอล|เยน|ยูโร|ปอนด์|baht|thb|usd|eur|jpy|gbp|sgd)/i
  );
  if (currencyAfter) {
    const v = parseFloat(currencyAfter[1]);
    if (Number.isFinite(v) && v > 0) return v;
  }

  const labelBefore = sanitized.match(
    /(?:จำนวน|ราคา|ยอด|เป็นเงิน|จ่าย|รับ|โอน|ทั้งหมด|฿|\$|€|£|¥|amount|price|total|spent|paid)\s*[:=]?\s*(\d+(?:\.\d+)?)/i
  );
  if (labelBefore) {
    const v = parseFloat(labelBefore[1]);
    if (Number.isFinite(v) && v > 0) return v;
  }

  // 3. Fallback: standalone numbers, ignoring long 10+ digit sequences (likely account/phone numbers)
  const numMatches = (sanitized.match(/\d+(?:\.\d+)?/g) || []).filter(
    (n) => n.replace(".", "").length <= 9
  );
  if (numMatches.length === 0) return null;

  const val = parseFloat(numMatches[0]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function extractDate(text: string): string {
  const lower = text.toLowerCase();
  const now = new Date();
  if (lower.includes("เมื่อวานซืน")) {
    now.setDate(now.getDate() - 2);
  } else if (lower.includes("เมื่อวาน") || lower.includes("yesterday")) {
    now.setDate(now.getDate() - 1);
  }
  return toIsoDate(now);
}

/**
 * Find all accounts mentioned in the spoken text, ordered by position in text.
 * Supports exact account names, partial words, account types, and Thai/EN bank aliases.
 */
export function matchAccountsInOrder(
  lowerText: string,
  accounts: AccountWithBalance[]
): string[] {
  const matches: { id: string; index: number }[] = [];

  for (const acc of accounts) {
    const accLower = acc.name.toLowerCase();
    let bestIndex = -1;

    // 0. Match saved account_number (full digits or last 4 digits spoken in text)
    if (acc.account_number) {
      const accDigits = acc.account_number.replace(/\D/g, "");
      const spokenCompact = lowerText.replace(/[\s\-]/g, "");
      if (accDigits.length >= 4) {
        const last4 = accDigits.slice(-4);
        const fullIdx = spokenCompact.indexOf(accDigits);
        const last4Idx = spokenCompact.indexOf(last4);
        if (fullIdx !== -1) bestIndex = fullIdx;
        else if (last4Idx !== -1) bestIndex = last4Idx;
      }
    }

    // 1. Direct full name match
    if (bestIndex === -1) {
      const directIdx = lowerText.indexOf(accLower);
      if (directIdx !== -1) {
        bestIndex = directIdx;
      }
    }

    // 2. Partial word match (words >= 3 chars in account name)
    if (bestIndex === -1) {
      const tokens = accLower.split(/[\s\-_]+/).filter((w) => w.length >= 3);
      for (const tok of tokens) {
        const idx = lowerText.indexOf(tok);
        if (idx !== -1 && (bestIndex === -1 || idx < bestIndex)) {
          bestIndex = idx;
        }
      }
    }

    // 3. Alias group match (e.g., user says "กสิกร" -> matches account named "KBank Savings")
    if (bestIndex === -1) {
      for (const group of ACCOUNT_ALIAS_GROUPS) {
        const accMatchesGroup =
          group.some((alias) => accLower.includes(alias)) ||
          (acc.type === "cash" && group.includes("cash")) ||
          (acc.type === "credit" && group.includes("credit")) ||
          (acc.type === "investment" && group.includes("investment"));

        if (accMatchesGroup) {
          for (const alias of group) {
            const idx = lowerText.indexOf(alias);
            if (idx !== -1 && (bestIndex === -1 || idx < bestIndex)) {
              bestIndex = idx;
            }
          }
        }
      }
    }

    if (bestIndex !== -1) {
      matches.push({ id: acc.id, index: bestIndex });
    }
  }

  matches.sort((a, b) => a.index - b.index);
  return Array.from(new Set(matches.map((m) => m.id)));
}

function extractPayee(
  text: string,
  lowerText: string,
  accounts: AccountWithBalance[]
): string | null {
  // 1. Known merchant/brand match
  const merchant = findMerchant(lowerText);
  if (merchant) return merchant;

  // 2. Preposition patterns in Thai & English (e.g., "ที่ร้านป้าแดง", "ให้คุณเอ", "จากบริษัท", "at Tesco")
  const patterns = [
    /(?:ที่ร้าน|ร้าน|ที่|ให้|กับ|จาก)\s*([^\d,]+?)(?=\s*(?:\d|บาท|ดอลลาร์|ผ่าน|ด้วย|บัญชี|บัตร|เมื่อวาน|วันนี้|$))/i,
    /(?:\bat\b|\bto\b|\bfrom\b)\s+([a-zA-Z0-9\s&'.-]+?)(?=\s*(?:\d|baht|usd|via|with|using|yesterday|today|$))/i,
  ];

  const accNames = accounts.map((a) => a.name.toLowerCase());
  const allBankAliases = ACCOUNT_ALIAS_GROUPS.flat();

  for (const regex of patterns) {
    const m = text.match(regex);
    if (m && m[1]) {
      const candidate = m[1].trim().replace(/^(?:ร้าน|คุณ)\s*/i, (p) => p);
      const candLower = candidate.toLowerCase();
      // Ignore if the matched phrase is actually a bank/account name
      const isAccountWord =
        accNames.some((n) => candLower.includes(n)) ||
        allBankAliases.some((a) => candLower === a);
      if (candidate.length >= 2 && candidate.length <= 40 && !isAccountWord) {
        return candidate;
      }
    }
  }

  return null;
}

export function matchCategory(
  lowerText: string,
  categories: Category[],
  type: "income" | "expense"
): string | null {
  const eligible = categories.filter((c) => c.type === type);
  const byName = eligible.find((c) => lowerText.includes(c.name.toLowerCase()));
  if (byName) return byName.id;

  for (const [groupKey, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (!keywords.some((kw) => lowerText.includes(kw))) continue;
    const matched = eligible.find((c) =>
      c.name.toLowerCase().includes(groupKey)
    );
    if (matched) return matched.id;
  }
  return null;
}

export function findMerchant(lowerText: string): string | null {
  return (
    KNOWN_MERCHANTS.find((m) => m.keywords.some((kw) => lowerText.includes(kw)))
      ?.display ?? null
  );
}

export function parseVoiceTranscript(
  transcript: string,
  accounts: AccountWithBalance[],
  categories: Category[]
): ParsedVoiceTransaction {
  const text = transcript.trim();
  const lower = text.toLowerCase();

  // 1. Detect transaction type
  let type: TransactionType = "expense";
  const withoutMethod = lower.replace(PAID_BY_TRANSFER, " ");
  if (TRANSFER_KEYWORDS.some((kw) => withoutMethod.includes(kw))) {
    type = "transfer";
  } else if (INCOME_KEYWORDS.some((kw) => lower.includes(kw))) {
    type = "income";
  }

  // 2. Extract amount & date (excluding card/account numbers)
  const amount = extractAmount(text, accounts);
  const date = extractDate(text);

  // 3. Match accounts (supports from -> to for transfers)
  const matchedAccounts = matchAccountsInOrder(lower, accounts);
  const accountId = matchedAccounts[0] ?? null;
  const toAccountId =
    type === "transfer" && matchedAccounts.length >= 2
      ? matchedAccounts[1]
      : null;

  // 4. Match payee / merchant
  const payee =
    type === "transfer" ? null : extractPayee(text, lower, accounts);

  // 5. Match category (only for income/expense)
  const categoryId =
    type === "transfer" ? null : matchCategory(lower, categories, type);

  return {
    type,
    amount,
    categoryId,
    accountId,
    toAccountId,
    payee,
    date,
    note: text,
    transcript: text,
  };
}
