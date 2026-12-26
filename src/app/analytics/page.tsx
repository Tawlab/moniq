"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney } from "@/lib/currency";
import { getIconComponent } from "@/lib/icons";

type RangeKey = "1m" | "3m" | "6m" | "1y" | "all";

export default function AnalyticsPage() {
  const { accounts, categories, transactions, netWorth, baseCurrency } =
    useMoniq();
  const { locale, t } = useLanguage();

  const [range, setRange] = useState<RangeKey>("6m");
  const [accountFilter, setAccountFilter] = useState("all");
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
  }, []);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const dateLocale = locale === "th" ? "th-TH" : "en-US";

  // Cutoff date based on selected range
  const cutoffIso = useMemo(() => {
    if (!now || range === "all") return "";
    const d = new Date(now.getFullYear(), now.getMonth(), 1);
    if (range === "3m") d.setMonth(d.getMonth() - 2);
    else if (range === "6m") d.setMonth(d.getMonth() - 5);
    else if (range === "1y") d.setMonth(d.getMonth() - 11);
    return d.toISOString().slice(0, 10);
  }, [now, range]);

  const filteredTx = useMemo(() => {
    return transactions.filter((tx) => {
      if (cutoffIso && tx.date < cutoffIso) return false;
      if (accountFilter !== "all" && tx.account_id !== accountFilter)
        return false;
      return true;
    });
  }, [transactions, cutoffIso, accountFilter]);

  // 1. Summary KPIs
  const kpis = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filteredTx) {
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      if (tx.type === "income") income += baseAmt;
      else if (tx.type === "expense") expense += baseAmt;
    }
    const net = income - expense;
    const savingsRate = income > 0 ? Math.round((net / income) * 100) : 0;
    return { income, expense, net, savingsRate };
  }, [filteredTx]);

  // 2. Monthly Income vs Expense & Net Worth Trend
  const monthlySeries = useMemo(() => {
    if (!now) return [];
    const count =
      range === "1m" ? 1 : range === "3m" ? 3 : range === "1y" ? 12 : 6;
    const buckets: {
      key: string;
      label: string;
      income: number;
      expense: number;
      netWorth: number;
    }[] = [];

    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        "0"
      )}`;
      const label = d.toLocaleDateString(dateLocale, { month: "short" });
      buckets.push({ key, label, income: 0, expense: 0, netWorth: 0 });
    }

    const map = new Map(buckets.map((b) => [b.key, b]));
    for (const tx of filteredTx) {
      const bucket = map.get(tx.date.slice(0, 7));
      if (!bucket) continue;
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      if (tx.type === "income") bucket.income += baseAmt;
      else if (tx.type === "expense") bucket.expense += baseAmt;
    }

    // Reconstruct approximate historical Net Worth backwards from current netWorth
    let runningNW = netWorth;
    for (let i = buckets.length - 1; i >= 0; i--) {
      buckets[i].netWorth = Math.round(runningNW);
      runningNW -= buckets[i].income - buckets[i].expense;
    }

    return buckets;
  }, [filteredTx, now, range, dateLocale, netWorth]);

  // 3. Spending by Category (Donut + Table)
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    let sum = 0;
    for (const tx of filteredTx) {
      if (tx.type !== "expense") continue;
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      const key = tx.category_id || "uncategorized";
      totals.set(key, (totals.get(key) || 0) + baseAmt);
      sum += baseAmt;
    }

    return Array.from(totals.entries())
      .map(([id, value]) => {
        const cat = categoryMap.get(id);
        return {
          id,
          name: cat?.name || t("uncategorized"),
          icon: cat?.icon || null,
          color: cat?.color || "#64748b",
          value,
          pct: sum > 0 ? (value / sum) * 100 : 0,
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [filteredTx, categoryMap, t]);

  // 4. Top Payees & Top Tags
  const rankings = useMemo(() => {
    const payeeMap = new Map<string, { total: number; count: number }>();
    const tagMap = new Map<string, { total: number; count: number }>();

    for (const tx of filteredTx) {
      if (tx.type !== "expense") continue;
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      if (tx.payee) {
        const prev = payeeMap.get(tx.payee) || { total: 0, count: 0 };
        payeeMap.set(tx.payee, {
          total: prev.total + baseAmt,
          count: prev.count + 1,
        });
      }
      for (const tag of tx.tags || []) {
        const prev = tagMap.get(tag) || { total: 0, count: 0 };
        tagMap.set(tag, { total: prev.total + baseAmt, count: prev.count + 1 });
      }
    }

    const topPayees = Array.from(payeeMap.entries())
      .map(([name, stat]) => ({ name, ...stat }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    const topTags = Array.from(tagMap.entries())
      .map(([name, stat]) => ({ name, ...stat }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    return { topPayees, topTags };
  }, [filteredTx]);

  const rangeTabs: { key: RangeKey; label: string }[] = [
    { key: "1m", label: t("range1m") },
    { key: "3m", label: t("range3m") },
    { key: "6m", label: t("range6m") },
    { key: "1y", label: t("range1y") },
    { key: "all", label: t("rangeAll") },
  ];

  return (
    <AppShell>
      {/* Header + Filters */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {t("navAnalytics")}
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            {t("analyticsSubtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-card border border-card-border">
            {rangeTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setRange(tab.key)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  range === tab.key
                    ? "bg-emerald-600 text-white shadow-sm"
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
            className="rounded-xl border border-card-border bg-card px-3 py-2 text-xs font-medium outline-none"
          >
            <option value="all">{t("allAccounts")}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6 animate-fade-up">
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <p className="text-xs text-muted mb-1">{t("totalIncome")}</p>
          <p className="text-lg sm:text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatMoney(kpis.income, baseCurrency)}
          </p>
        </div>
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <p className="text-xs text-muted mb-1">{t("totalExpense")}</p>
          <p className="text-lg sm:text-2xl font-bold tabular-nums text-rose-500">
            {formatMoney(kpis.expense, baseCurrency)}
          </p>
        </div>
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <p className="text-xs text-muted mb-1">{t("netSavings")}</p>
          <p
            className={`text-lg sm:text-2xl font-bold tabular-nums ${
              kpis.net >= 0 ? "text-foreground" : "text-rose-500"
            }`}
          >
            {formatMoney(kpis.net, baseCurrency, { showSign: true })}
          </p>
        </div>
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <p className="text-xs text-muted mb-1">{t("savingsRate")}</p>
          <p className="text-lg sm:text-2xl font-bold tabular-nums text-indigo-500">
            {kpis.savingsRate}%
          </p>
        </div>
      </div>

      {/* Charts Row 1: Income vs Expense + Net Worth Trend */}
      <div
        className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 mb-6 animate-fade-up"
        style={{ animationDelay: "70ms" }}
      >
        {/* Income vs Expense */}
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5">
          <h2 className="text-sm font-semibold mb-4">
            {t("incomeVsExpenseTrend")}
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} barGap={6}>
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
                  formatter={(v) => formatMoney(Number(v), baseCurrency)}
                />
                <Bar
                  dataKey="income"
                  name={t("income")}
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={22}
                />
                <Bar
                  dataKey="expense"
                  name={t("expense")}
                  fill="#f43f5e"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={22}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Net Worth Trend */}
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5">
          <h2 className="text-sm font-semibold mb-4">{t("netWorthTrend")}</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries}>
                <defs>
                  <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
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
                  width={56}
                  tick={{ fontSize: 11, fill: "#94a3b8" }}
                  tickFormatter={(v) =>
                    formatMoney(Number(v), baseCurrency, { compact: true })
                  }
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid var(--card-border)",
                    backgroundColor: "var(--card)",
                    fontSize: "12px",
                  }}
                  formatter={(v) => formatMoney(Number(v), baseCurrency)}
                />
                <Area
                  type="monotone"
                  dataKey="netWorth"
                  name={t("netWorth")}
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#nwGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Donut Chart + Category Table */}
      <div
        className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 mb-6 animate-fade-up"
        style={{ animationDelay: "120ms" }}
      >
        <h2 className="text-sm font-semibold mb-4">
          {t("spendingByCategory")}
        </h2>
        {categoryBreakdown.length === 0 ? (
          <p className="text-sm text-muted text-center py-10">
            {t("noDataInRange")}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={95}
                    paddingAngle={3}
                  >
                    {categoryBreakdown.map((entry) => (
                      <Cell key={entry.id} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid var(--card-border)",
                      backgroundColor: "var(--card)",
                      fontSize: "12px",
                    }}
                    formatter={(v) => formatMoney(Number(v), baseCurrency)}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-3">
              {categoryBreakdown.map((item) => {
                const Icon = getIconComponent(item.icon);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-7 w-7 rounded-lg flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: item.color }}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-medium truncate">{item.name}</span>
                    </div>
                    <div className="text-right shrink-0 ml-3">
                      <span className="font-semibold tabular-nums">
                        {formatMoney(item.value, baseCurrency)}
                      </span>
                      <span className="text-xs text-muted ml-2 tabular-nums">
                        {Math.round(item.pct)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Row 3: Top Payees + Top Tags */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 animate-fade-up"
        style={{ animationDelay: "160ms" }}
      >
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5">
          <h2 className="text-sm font-semibold mb-4">{t("topPayees")}</h2>
          {rankings.topPayees.length === 0 ? (
            <p className="text-xs text-muted py-6 text-center">
              {t("noDataInRange")}
            </p>
          ) : (
            <div className="space-y-3.5">
              {rankings.topPayees.map((p, idx) => {
                const maxVal = rankings.topPayees[0]?.total || 1;
                const pct = Math.min(100, (p.total / maxVal) * 100);
                return (
                  <div key={p.name}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-6 w-6 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-medium truncate">{p.name}</span>
                        <span className="text-xs text-muted">
                          ({p.count} {t("txCount")})
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums ml-2">
                        {formatMoney(p.total, baseCurrency)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted-bg overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500/80 transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5">
          <h2 className="text-sm font-semibold mb-4">{t("topTags")}</h2>
          {rankings.topTags.length === 0 ? (
            <p className="text-xs text-muted py-6 text-center">
              {t("noDataInRange")}
            </p>
          ) : (
            <div className="space-y-3.5">
              {rankings.topTags.map((tg) => {
                const maxVal = rankings.topTags[0]?.total || 1;
                const pct = Math.min(100, (tg.total / maxVal) * 100);
                return (
                  <div key={tg.name}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-500 text-xs font-medium">
                          #{tg.name}
                        </span>
                        <span className="text-xs text-muted">
                          ({tg.count} {t("txCount")})
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums ml-2">
                        {formatMoney(tg.total, baseCurrency)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted-bg overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-500/80 transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
