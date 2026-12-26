import type { AccountWithBalance, Category, TransactionType } from "@/lib/types";

export interface ParsedVoiceTransaction {
  type: TransactionType;
  amount: number | null;
  categoryId: string | null;
  accountId: string | null;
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

const TRANSFER_KEYWORDS = ["โอนเงิน", "โอนไป", "โอนเข้า", "โอน", "transfer"];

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
    "คาเฟ่",
    "น้ำดื่ม",
    "เซเว่น",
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

function extractAmount(text: string): number | null {
  const cleaned = text.replace(/,/g, "");

  // Match number + Thai/EN multiplier (e.g., "2 พัน", "1.5 หมื่น", "500k")
  const multMatch = cleaned.match(
    /(\d+(?:\.\d+)?)\s*(ร้อย|พัน|หมื่น|แสน|ล้าน|k|K|m|M)/
  );
  if (multMatch) {
    const base = parseFloat(multMatch[1]);
    const unit = multMatch[2];
    const factors: Record<string, number> = {
      ร้อย: 100,
      พัน: 1000,
      หมื่น: 10000,
      แสน: 100000,
      ล้าน: 1000000,
      k: 1000,
      K: 1000,
      m: 1000000,
      M: 1000000,
    };
    return base * (factors[unit] || 1);
  }

  // Standard number match (prefer number near currency words or largest standalone number)
  const numMatches = cleaned.match(/\d+(?:\.\d+)?/g);
  if (!numMatches || numMatches.length === 0) return null;

  const val = parseFloat(numMatches[numMatches.length - 1]);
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
  return now.toISOString().slice(0, 10);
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
  if (TRANSFER_KEYWORDS.some((kw) => lower.includes(kw))) {
    type = "transfer";
  } else if (INCOME_KEYWORDS.some((kw) => lower.includes(kw))) {
    type = "income";
  }

  // 2. Extract amount & date
  const amount = extractAmount(text);
  const date = extractDate(text);

  // 3. Match account by name
  let accountId: string | null = null;
  for (const acc of accounts) {
    if (acc.name && lower.includes(acc.name.toLowerCase())) {
      accountId = acc.id;
      break;
    }
  }

  // 4. Match category (only for income/expense)
  let categoryId: string | null = null;
  if (type !== "transfer") {
    const eligible = categories.filter((c) => c.type === type);

    // Direct match with user's category name first
    for (const cat of eligible) {
      if (lower.includes(cat.name.toLowerCase())) {
        categoryId = cat.id;
        break;
      }
    }

    // Keyword group match
    if (!categoryId) {
      for (const [groupKey, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
        if (keywords.some((kw) => lower.includes(kw))) {
          const matched = eligible.find((c) =>
            c.name.toLowerCase().includes(groupKey)
          );
          if (matched) {
            categoryId = matched.id;
            break;
          }
        }
      }
    }
  }

  return {
    type,
    amount,
    categoryId,
    accountId,
    date,
    note: text,
    transcript: text,
  };
}
