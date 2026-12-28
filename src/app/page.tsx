"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  ChevronRight,
  Plus,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney } from "@/lib/currency";
import { getAccountTypeIcon, getIconComponent } from "@/lib/icons";

export default function DashboardPage() {
  const {
    profile,
    accounts,
    categories,
    transactions,
    budgets,
    dueAlerts,
    netWorth,
    baseCurrency,
    privacyMode,
    openQuickAdd,
  } = useMoniq();
  const { locale, t } = useLanguage();

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
  }, []);

  const currentMonthKey = now
    ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
    : "";

  const dateLocale = locale === "th" ? "th-TH" : "en-US";

  const monthlyStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    const catTotals = new Map<string, number>();

    for (const tx of transactions) {
      if (!currentMonthKey || !tx.date.startsWith(currentMonthKey)) continue;
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      if (tx.type === "income") {
        income += baseAmt;
      } else if (tx.type === "expense") {
        expense += baseAmt;
        const key = tx.category_id || "uncategorized";
        catTotals.set(key, (catTotals.get(key) || 0) + baseAmt);
      }
    }

    const topCategories = Array.from(catTotals.entries())
      .map(([catId, total]) => ({
        id: catId,
        category: categoryMap.get(catId),
        total,
        pct: expense > 0 ? (total / expense) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    const net = income - expense;
    const savingsRate = income > 0 ? Math.round((net / income) * 100) : 0;

    return { income, expense, net, savingsRate, topCategories };
  }, [transactions, currentMonthKey, categoryMap]);

  const cashFlowData = useMemo(() => {
    if (!now) return [];
    const months: {
      key: string;
      label: string;
      income: number;
      expense: number;
    }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        "0"
      )}`;
      const label = d.toLocaleDateString(dateLocale, { month: "short" });
      months.push({ key, label, income: 0, expense: 0 });
    }
    const map = new Map(months.map((m) => [m.key, m]));
    for (const tx of transactions) {
      const mKey = tx.date.slice(0, 7);
      const bucket = map.get(mKey);
      if (!bucket) continue;
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      if (tx.type === "income") bucket.income += baseAmt;
      else if (tx.type === "expense") bucket.expense += baseAmt;
    }
    return months;
  }, [transactions, now, dateLocale]);

  const recentTransactions = transactions.slice(0, 6);

  const budgetHealth = useMemo(() => {
    if (!currentMonthKey || budgets.length === 0) return [];
    const spentMap = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== "expense" || !tx.category_id) continue;
      if (!tx.date.startsWith(currentMonthKey)) continue;
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      spentMap.set(tx.category_id, (spentMap.get(tx.category_id) || 0) + baseAmt);
    }
    return budgets
      .map((b) => {
        const spent = spentMap.get(b.category_id) || 0;
        const limit = Number(b.amount) || 1;
        const pct = (spent / limit) * 100;
        return {
          id: b.id,
          category: categoryMap.get(b.category_id),
          spent,
          limit,
          pct,
        };
      })
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 3);
  }, [budgets, transactions, currentMonthKey, categoryMap]);

  return (
    <AppShell>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {profile?.full_name
              ? `${t("welcomeBack")}, ${profile.full_name.split(" ")[0]}`
              : t("overview")}
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            {now
              ? now.toLocaleDateString(dateLocale, {
                  month: "long",
                  year: "numeric",
                })
              : t("overview")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/accounts"
            className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-card-border bg-card hover:bg-muted-bg text-xs font-medium px-3 py-2.5 transition"
          >
            <Wallet className="h-3.5 w-3.5 text-emerald-500" />
            {t("addAccount")}
          </Link>
          <button
            type="button"
            onClick={() => openQuickAdd(null)}
            className="hidden sm:inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white text-sm font-medium px-4 py-2.5 transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t("quickAdd")}
          </button>
        </div>
      </div>

      {/* Due / Overdue Bills Alert Banner */}
      {dueAlerts.length > 0 && (
        <Link
          href="/recurring"
          className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm hover:bg-amber-500/15 transition animate-fade-up"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Bell className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-foreground text-xs sm:text-sm truncate">
                {t("billAlertBanner")} ({dueAlerts.length} {t("billsUnit")})
              </p>
              <p className="text-xs text-muted truncate">
                {dueAlerts
                  .slice(0, 3)
                  .map((a) => a.bill.title)
                  .join(" · ")}
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
        </Link>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6 animate-fade-up">
        <div className="col-span-2 sm:col-span-1 relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 dark:from-emerald-950 dark:via-slate-900 dark:to-slate-950 text-white p-4 sm:p-5 border border-slate-800 shadow-md card-interactive">
          <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-emerald-400/20 blur-2xl" />
          <div className="flex items-center justify-between text-slate-300 text-xs font-medium mb-2">
            <span>{t("netWorth")}</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="text-xl sm:text-2xl font-bold tabular-nums tracking-tight">
            {formatMoney(netWorth, baseCurrency, { masked: privacyMode })}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {t("acrossAccounts")} {accounts.length} {t("accountsUnit")}
          </p>
        </div>

        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <div className="flex items-center justify-between text-muted text-xs font-medium mb-2">
            <span>{t("income")}</span>
            <span className="h-6 w-6 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <ArrowDownLeft className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-lg sm:text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatMoney(monthlyStats.income, baseCurrency, {
              masked: privacyMode,
            })}
          </p>
          <p className="text-[11px] text-muted mt-1">{t("thisMonth")}</p>
        </div>

        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <div className="flex items-center justify-between text-muted text-xs font-medium mb-2">
            <span>{t("expense")}</span>
            <span className="h-6 w-6 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center">
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-lg sm:text-2xl font-bold tabular-nums text-rose-500">
            {formatMoney(monthlyStats.expense, baseCurrency, {
              masked: privacyMode,
            })}
          </p>
          <p className="text-[11px] text-muted mt-1">{t("thisMonth")}</p>
        </div>

        <div className="col-span-2 sm:col-span-1 rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <div className="flex items-center justify-between text-muted text-xs font-medium mb-2">
            <span>{t("netCashFlow")}</span>
            <span className="h-6 w-6 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
              <TrendingUp className="h-3.5 w-3.5" />
            </span>
          </div>
          <p
            className={`text-lg sm:text-2xl font-bold tabular-nums ${
              monthlyStats.net >= 0 ? "text-foreground" : "text-rose-500"
            }`}
          >
            {formatMoney(monthlyStats.net, baseCurrency, {
              showSign: true,
              masked: privacyMode,
            })}
          </p>
          <p className="text-[11px] text-muted mt-1">
            {t("savingsRate")}:{" "}
            <span className="font-semibold">{monthlyStats.savingsRate}%</span>
          </p>
        </div>
      </div>

      {/* Main Bento Grid: Chart + Top Spending */}
      <div
        className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 mb-6 animate-fade-up"
        style={{ animationDelay: "70ms" }}
      >
        <div className="lg:col-span-2 rounded-2xl bg-card border border-card-border p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold">{t("cashFlow6m")}</h2>
              <p className="text-xs text-muted">
                {t("incomeVsExpenseIn")} {baseCurrency}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                {t("income")}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                {t("expense")}
              </span>
            </div>
          </div>

          <div className="h-56 sm:h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashFlowData} barGap={6}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="currentColor"
                  className="text-card-border"
                />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#94a3b8" }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={52}
                  tick={{ fontSize: 11, fill: "#94a3b8" }}
                  tickFormatter={(v) =>
                    formatMoney(Number(v), baseCurrency, { compact: true })
                  }
                />
                <Tooltip
                  cursor={{ fill: "rgba(148,163,184,0.1)" }}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid var(--card-border)",
                    backgroundColor: "var(--card)",
                    fontSize: "12px",
                  }}
                  formatter={(value) => formatMoney(Number(value), baseCurrency)}
                />
                <Bar
                  dataKey="income"
                  name={t("income")}
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
                <Bar
                  dataKey="expense"
                  name={t("expense")}
                  fill="#f43f5e"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Spending Categories */}
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold">{t("topSpending")}</h2>
            <p className="text-xs text-muted">{t("breakdownThisMonth")}</p>
          </div>

          {monthlyStats.topCategories.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-muted">
              <p className="text-sm">{t("noExpensesYet")}</p>
              <p className="text-xs mt-1">{t("tapPlusFirst")}</p>
            </div>
          ) : (
            <div className="space-y-3.5 flex-1">
              {monthlyStats.topCategories.map((item) => {
                const Icon = getIconComponent(item.category?.icon);
                const color = item.category?.color || "#64748b";
                return (
                  <div key={item.id}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-6 w-6 rounded-lg flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: color }}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className="font-medium truncate">
                          {item.category?.name || t("uncategorized")}
                        </span>
                      </div>
                      <div className="text-right shrink-0 ml-2">
                        <span className="font-semibold tabular-nums">
                          {formatMoney(item.total, baseCurrency)}
                        </span>
                        <span className="text-muted ml-1.5 tabular-nums">
                          {Math.round(item.pct)}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted-bg overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, item.pct)}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Budget Health Strip (when user has budgets) */}
      {budgetHealth.length > 0 && (
        <div
          className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 mb-6 animate-fade-up"
          style={{ animationDelay: "110ms" }}
        >
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="text-sm font-semibold">{t("navBudgets")}</h2>
            <Link
              href="/budgets"
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-0.5"
            >
              {t("manage")} <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {budgetHealth.map((b) => {
              const barColor =
                b.pct >= 100
                  ? "bg-rose-500"
                  : b.pct >= 75
                  ? "bg-amber-500"
                  : "bg-emerald-500";
              return (
                <div
                  key={b.id}
                  className="rounded-xl border border-card-border bg-background/60 p-3"
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold truncate">
                      {b.category?.name || t("uncategorized")}
                    </span>
                    <span className="text-muted tabular-nums font-medium">
                      {Math.round(b.pct)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-muted-bg overflow-hidden mb-1.5">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${Math.min(100, b.pct)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted tabular-nums">
                    {formatMoney(b.spent, baseCurrency)} /{" "}
                    {formatMoney(b.limit, baseCurrency)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Grid: Accounts Strip + Recent Transactions */}
      <div
        className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 animate-fade-up"
        style={{ animationDelay: "140ms" }}
      >
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">{t("navAccounts")}</h2>
            <Link
              href="/accounts"
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-0.5"
            >
              {t("manage")} <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {accounts.length === 0 ? (
            <div className="text-center py-6">
              <p className="text-xs text-muted mb-3">{t("noAccountsYet")}</p>
              <Link
                href="/accounts"
                className="inline-flex items-center gap-1.5 rounded-xl bg-muted-bg px-3 py-2 text-xs font-medium hover:bg-card-border transition"
              >
                <Plus className="h-3.5 w-3.5" /> {t("addAccount")}
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {accounts.slice(0, 5).map((acc) => {
                const Icon = getAccountTypeIcon(acc.type);
                return (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between rounded-xl border border-card-border px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: acc.color || "#0f172a" }}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {acc.name}
                        </p>
                        <p className="text-[11px] text-muted uppercase">
                          {acc.type} · {acc.currency}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <p className="text-sm font-semibold tabular-nums">
                        {formatMoney(acc.current_balance, acc.currency, {
                          masked: privacyMode,
                        })}
                      </p>
                      {acc.currency !== baseCurrency && (
                        <p className="text-[10px] text-muted tabular-nums">
                          ≈ {formatMoney(acc.base_balance, baseCurrency)}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Transactions */}
        <div className="lg:col-span-2 rounded-2xl bg-card border border-card-border p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">{t("recentTransactions")}</h2>
            <Link
              href="/transactions"
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-0.5"
            >
              {t("viewAll")} <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="text-center py-10 text-muted">
              <p className="text-sm">{t("noTransactionsYet")}</p>
              <button
                type="button"
                onClick={() => openQuickAdd(null)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium px-4 py-2 transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> {t("recordFirstTx")}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-card-border">
              {recentTransactions.map((tx) => {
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
                  tx.type === "transfer" ? "#6366f1" : cat?.color || "#64748b";

                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => openQuickAdd(tx)}
                    className="w-full flex items-center justify-between py-3 first:pt-0 last:pb-0 hover:bg-muted-bg/50 -mx-2 px-2 rounded-xl transition text-left cursor-pointer"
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
                        <p className="text-xs text-muted truncate">
                          {tx.date} · {acc?.name || t("account")}
                          {tx.note ? ` · ${tx.note}` : ""}
                        </p>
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
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
