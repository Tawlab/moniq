"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Plus, Search, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney } from "@/lib/currency";
import { getIconComponent } from "@/lib/icons";
import type { Transaction, TransactionType } from "@/lib/types";

export default function TransactionsPage() {
  const { accounts, categories, transactions, baseCurrency, openQuickAdd } =
    useMoniq();
  const { locale, t } = useLanguage();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [monthFilter, setMonthFilter] = useState("");
  const [thisMonthIso, setThisMonthIso] = useState("");
  const [lastMonthIso, setLastMonthIso] = useState("");
  const [todayIso, setTodayIso] = useState("");
  const [yesterdayIso, setYesterdayIso] = useState("");

  useEffect(() => {
    const now = new Date();
    const currM = now.toISOString().slice(0, 7);
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevM = `${prevDate.getFullYear()}-${String(
      prevDate.getMonth() + 1
    ).padStart(2, "0")}`;
    setMonthFilter(currM);
    setThisMonthIso(currM);
    setLastMonthIso(prevM);
    setTodayIso(now.toISOString().slice(0, 10));
    setYesterdayIso(
      new Date(now.getTime() - 86400000).toISOString().slice(0, 10)
    );
  }, []);

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (monthFilter && !tx.date.startsWith(monthFilter)) return false;
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (
        accountFilter !== "all" &&
        tx.account_id !== accountFilter &&
        tx.to_account_id !== accountFilter
      )
        return false;
      if (categoryFilter !== "all" && tx.category_id !== categoryFilter)
        return false;
      if (q) {
        const catName =
          (tx.category_id && categoryMap.get(tx.category_id)?.name) || "";
        const accName = accountMap.get(tx.account_id)?.name || "";
        const hay = `${tx.payee || ""} ${tx.note || ""} ${catName} ${accName} ${(
          tx.tags || []
        ).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    transactions,
    monthFilter,
    typeFilter,
    accountFilter,
    categoryFilter,
    search,
    categoryMap,
    accountMap,
  ]);

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      if (tx.type === "income") income += baseAmt;
      else if (tx.type === "expense") expense += baseAmt;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const groupedByDate = useMemo(() => {
    const map = new Map<
      string,
      { date: string; items: Transaction[]; net: number }
    >();
    for (const tx of filtered) {
      const existing = map.get(tx.date) || { date: tx.date, items: [], net: 0 };
      existing.items.push(tx);
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      if (tx.type === "income") existing.net += baseAmt;
      else if (tx.type === "expense") existing.net -= baseAmt;
      map.set(tx.date, existing);
    }
    return Array.from(map.values());
  }, [filtered]);

  const formatDateHeading = (iso: string) => {
    if (todayIso && iso === todayIso) return t("today");
    if (yesterdayIso && iso === yesterdayIso) return t("yesterday");
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(
      locale === "th" ? "th-TH" : "en-US",
      {
        weekday: "short",
        month: "short",
        day: "numeric",
      }
    );
  };

  const typeTabs: { key: "all" | TransactionType; label: string }[] = [
    { key: "all", label: t("all") },
    { key: "expense", label: t("expense") },
    { key: "income", label: t("income") },
    { key: "transfer", label: t("transfer") },
  ];

  return (
    <AppShell>
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {t("navTransactions")}
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            {filtered.length} {t("records")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openQuickAdd(null)}
          className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-3.5 py-2.5 transition cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {t("add")}
        </button>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl bg-card border border-card-border p-3.5 sm:p-4 mb-5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchPlaceholder")}
              className="w-full rounded-xl border border-card-border bg-background pl-10 pr-8 py-2 text-sm outline-none focus:border-emerald-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMonthFilter(thisMonthIso)}
              className={`px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                monthFilter === thisMonthIso && thisMonthIso
                  ? "bg-emerald-600 text-white"
                  : "bg-muted-bg text-muted hover:text-foreground"
              }`}
            >
              {t("thisMonth")}
            </button>
            <button
              type="button"
              onClick={() => setMonthFilter(lastMonthIso)}
              className={`px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                monthFilter === lastMonthIso && lastMonthIso
                  ? "bg-emerald-600 text-white"
                  : "bg-muted-bg text-muted hover:text-foreground"
              }`}
            >
              {locale === "th" ? "เดือนที่แล้ว" : "Last Month"}
            </button>
            <button
              type="button"
              onClick={() => setMonthFilter("")}
              className={`px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                monthFilter === ""
                  ? "bg-emerald-600 text-white"
                  : "bg-muted-bg text-muted hover:text-foreground"
              }`}
            >
              {t("allTime")}
            </button>
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="rounded-xl border border-card-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-muted-bg">
            {typeTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTypeFilter(tab.key)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  typeFilter === tab.key
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-xl border border-card-border bg-background px-3 py-1.5 text-xs outline-none"
          >
            <option value="all">{t("allAccounts")}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-card-border bg-background px-3 py-1.5 text-xs outline-none"
          >
            <option value="all">{t("allCategories")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Filtered Totals Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4 mb-6">
        <div className="rounded-xl bg-card border border-card-border px-3.5 py-3">
          <p className="text-[11px] text-muted">{t("income")}</p>
          <p className="text-sm sm:text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatMoney(summary.income, baseCurrency)}
          </p>
        </div>
        <div className="rounded-xl bg-card border border-card-border px-3.5 py-3">
          <p className="text-[11px] text-muted">{t("expense")}</p>
          <p className="text-sm sm:text-base font-bold tabular-nums text-rose-500">
            {formatMoney(summary.expense, baseCurrency)}
          </p>
        </div>
        <div className="rounded-xl bg-card border border-card-border px-3.5 py-3">
          <p className="text-[11px] text-muted">{t("net")}</p>
          <p className="text-sm sm:text-base font-bold tabular-nums">
            {formatMoney(summary.net, baseCurrency, { showSign: true })}
          </p>
        </div>
      </div>

      {/* Grouped Transaction List */}
      {groupedByDate.length === 0 ? (
        <div className="rounded-2xl bg-card border border-card-border p-12 text-center text-muted animate-fade-up">
          <p className="text-sm">{t("noMatchingTx")}</p>
        </div>
      ) : (
        <div className="space-y-4 animate-fade-up">
          {groupedByDate.map((group) => (
            <div
              key={group.date}
              className="rounded-2xl bg-card border border-card-border overflow-hidden"
            >
              <div className="flex items-center justify-between px-4 py-2.5 bg-muted-bg/60 border-b border-card-border">
                <span className="text-xs font-semibold">
                  {formatDateHeading(group.date)}
                </span>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    group.net > 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : group.net < 0
                      ? "text-rose-500"
                      : "text-muted"
                  }`}
                >
                  {formatMoney(group.net, baseCurrency, { showSign: true })}
                </span>
              </div>

              <div className="divide-y divide-card-border">
                {group.items.map((tx) => {
                  const cat = tx.category_id
                    ? categoryMap.get(tx.category_id)
                    : null;
                  const acc = accountMap.get(tx.account_id);
                  const toAcc = tx.to_account_id
                    ? accountMap.get(tx.to_account_id)
                    : null;
                  const Icon =
                    tx.type === "transfer"
                      ? ArrowLeftRight
                      : getIconComponent(cat?.icon);
                  const color =
                    tx.type === "transfer"
                      ? "#6366f1"
                      : cat?.color || "#64748b";

                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => openQuickAdd(tx)}
                      className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted-bg/40 transition text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="h-9 w-9 rounded-xl flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: color }}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {tx.type === "transfer"
                              ? `${acc?.name || t("account")} → ${
                                  toAcc?.name || t("account")
                                }`
                              : tx.payee || cat?.name || t("uncategorized")}
                          </p>
                          <div className="flex items-center gap-1.5 flex-wrap text-xs text-muted mt-0.5">
                            <span>{acc?.name || t("account")}</span>
                            {cat && tx.payee && <span>· {cat.name}</span>}
                            {tx.note && (
                              <span className="truncate max-w-[180px]">
                                · {tx.note}
                              </span>
                            )}
                            {tx.tags?.map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.2 rounded bg-muted-bg text-[10px]"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 ml-3">
                        <p
                          className={`text-sm font-semibold tabular-nums ${
                            tx.type === "income"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : tx.type === "transfer"
                              ? "text-indigo-500"
                              : "text-foreground"
                          }`}
                        >
                          {tx.type === "income"
                            ? "+"
                            : tx.type === "expense"
                            ? "-"
                            : ""}
                          {formatMoney(tx.amount, tx.currency)}
                        </p>
                        {tx.currency !== baseCurrency &&
                          tx.type !== "transfer" && (
                            <p className="text-[10px] text-muted tabular-nums">
                              ≈{" "}
                              {formatMoney(
                                tx.amount * (tx.exchange_rate || 1),
                                baseCurrency
                              )}
                            </p>
                          )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
