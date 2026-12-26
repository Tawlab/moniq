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
 * Approximate conversion rate from `fromCurrency` to `toCurrency`.
 * Users can override this rate per transaction.
 */
export function getApproxRate(fromCurrency: string, toCurrency: string): number {
  if (fromCurrency === toCurrency) return 1;
  const from = getCurrencyInfo(fromCurrency);
  const to = getCurrencyInfo(toCurrency);
  const rate = to.rateToUSD / from.rateToUSD;
  return Number(rate.toFixed(4));
}

export function formatMoney(
  amount: number,
  currency: string = "THB",
  options?: { compact?: boolean; showSign?: boolean }
): string {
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
