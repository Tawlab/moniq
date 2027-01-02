export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
  rateToUSD: number;
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: "THB", name: "Thai Baht", symbol: "฿", rateToUSD: 34.5 },
  { code: "USD", name: "US Dollar", symbol: "$", rateToUSD: 1 },
  { code: "EUR", name: "Euro", symbol: "€", rateToUSD: 0.92 },
  { code: "GBP", name: "British Pound", symbol: "£", rateToUSD: 0.79 },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", rateToUSD: 152 },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$", rateToUSD: 1.34 },
  { code: "AUD", name: "Australian Dollar", symbol: "A$", rateToUSD: 1.54 },
  { code: "CNY", name: "Chinese Yuan", symbol: "¥", rateToUSD: 7.25 },
  { code: "KRW", name: "South Korean Won", symbol: "₩", rateToUSD: 1380 },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$", rateToUSD: 7.78 },
];

const FX_CACHE_KEY = "moniq_fx_rates_v1";
const FX_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export type LiveRates = Record<string, number>;

/**
 * Loads live exchange rates (USD base) from free Open Exchange Rate API,
 * cached in localStorage for 6 hours. Falls back gracefully if offline.
 */
export async function fetchLiveRates(): Promise<LiveRates | null> {
  try {
    const cachedRaw = localStorage.getItem(FX_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as {
        ts: number;
        rates: Record<string, number>;
      };
      if (Date.now() - parsed.ts < FX_TTL_MS && parsed.rates) {
        return parsed.rates;
      }
    }
  } catch {
    // ignore storage errors
  }

  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD");
    if (!res.ok) return null;
    const json = (await res.json()) as {
      result?: string;
      rates?: Record<string, number>;
    };
    if (json.result === "success" && json.rates) {
      try {
        localStorage.setItem(
          FX_CACHE_KEY,
          JSON.stringify({ ts: Date.now(), rates: json.rates })
        );
      } catch {
        // ignore
      }
      return json.rates;
    }
  } catch {
    // offline fallback
  }
  return null;
}

export function getCurrencyInfo(code: string): CurrencyInfo {
  return (
    CURRENCIES.find((c) => c.code === code) ?? {
      code,
      name: code,
      symbol: code,
      rateToUSD: 1,
    }
  );
}

/**
 * Conversion rate from `fromCurrency` to `toCurrency` using `live` rates
 * when given, falling back to built-in approximate rates. Components should
 * use `getRate` from useMoniq(), which supplies the live rates.
 */
export function getApproxRate(
  fromCurrency: string,
  toCurrency: string,
  live?: LiveRates | null
): number {
  if (fromCurrency === toCurrency) return 1;
  const perUsd = (code: string) =>
    live?.[code] || getCurrencyInfo(code).rateToUSD;
  const rate = perUsd(toCurrency) / perUsd(fromCurrency);
  // Same precision as transactions.exchange_rate.
  return Number(rate.toFixed(6));
}

export function formatMoney(
  amount: number,
  currency: string = "THB",
  options?: { compact?: boolean; showSign?: boolean; masked?: boolean }
): string {
  if (options?.masked) return "••••";

  const abs = Math.abs(amount);
  const isZeroDecimal = currency === "JPY" || currency === "KRW";

  let formatted: string;
  try {
    formatted = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      notation: options?.compact ? "compact" : "standard",
      minimumFractionDigits: options?.compact || isZeroDecimal ? 0 : 2,
      maximumFractionDigits: options?.compact ? 1 : isZeroDecimal ? 0 : 2,
    }).format(abs);
  } catch {
    formatted = `${currency} ${abs.toFixed(2)}`;
  }

  if (amount < 0) return `-${formatted}`;
  if (options?.showSign && amount > 0) return `+${formatted}`;
  return formatted;
}
