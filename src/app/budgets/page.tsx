"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Pencil,
  PieChart,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { getSupabase } from "@/lib/supabase";
import { CURRENCIES, formatMoney, getApproxRate } from "@/lib/currency";
import { getIconComponent } from "@/lib/icons";
import type { Budget, BudgetPeriod } from "@/lib/types";

export default function BudgetsPage() {
  const {
    user,
    categories,
    transactions,
    budgets,
    baseCurrency,
    refreshData,
  } = useMoniq();
  const { t } = useLanguage();
  const supabase = getSupabase();

  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
  }, []);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(baseCurrency);
  const [period, setPeriod] = useState<BudgetPeriod>("monthly");
  const [rollover, setRollover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === "expense"),
    [categories]
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const monthKeys = useMemo(() => {
    if (!now) return { current: "", prev: "", daysLeft: 1 };
    const y = now.getFullYear();
    const m = now.getMonth();
    const current = `${y}-${String(m + 1).padStart(2, "0")}`;
    const prevDate = new Date(y, m - 1, 1);
    const prev = `${prevDate.getFullYear()}-${String(
      prevDate.getMonth() + 1
    ).padStart(2, "0")}`;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);
    return { current, prev, daysLeft };
  }, [now]);

  // Compute spent per category for current & previous month (in baseCurrency)
  const spentByCategory = useMemo(() => {
    const currMap = new Map<string, number>();
    const prevMap = new Map<string, number>();

    for (const tx of transactions) {
      if (tx.type !== "expense" || !tx.category_id) continue;
      const baseAmt = Number(tx.amount) * (Number(tx.exchange_rate) || 1);
      if (monthKeys.current && tx.date.startsWith(monthKeys.current)) {
        currMap.set(
          tx.category_id,
          (currMap.get(tx.category_id) || 0) + baseAmt
        );
      } else if (monthKeys.prev && tx.date.startsWith(monthKeys.prev)) {
        prevMap.set(
          tx.category_id,
          (prevMap.get(tx.category_id) || 0) + baseAmt
        );
      }
    }
    return { currMap, prevMap };
  }, [transactions, monthKeys]);

  const budgetRows = useMemo(() => {
    return budgets.map((b) => {
      const rate = getApproxRate(b.currency, baseCurrency);
      const baseLimit = Number(b.amount) * rate;
      const spent = spentByCategory.currMap.get(b.category_id) || 0;
      const prevSpent = spentByCategory.prevMap.get(b.category_id) || 0;
      const rolloverDelta = b.rollover ? baseLimit - prevSpent : 0;
      const effectiveLimit = Math.max(0, baseLimit + rolloverDelta);
      const remaining = effectiveLimit - spent;
      const pct = effectiveLimit > 0 ? (spent / effectiveLimit) * 100 : 100;
      const perDay = remaining > 0 ? remaining / monthKeys.daysLeft : 0;

      return {
        budget: b,
        category: categoryMap.get(b.category_id),
        baseLimit,
        rolloverDelta,
        effectiveLimit,
        spent,
        remaining,
        pct,
        perDay,
      };
    });
  }, [budgets, baseCurrency, spentByCategory, categoryMap, monthKeys.daysLeft]);

  const totals = useMemo(() => {
    let budgeted = 0;
    let spent = 0;
    for (const row of budgetRows) {
      budgeted += row.effectiveLimit;
      spent += row.spent;
    }
    const remaining = budgeted - spent;
    const pct = budgeted > 0 ? (spent / budgeted) * 100 : 0;
    return { budgeted, spent, remaining, pct };
  }, [budgetRows]);

  const openNew = () => {
    setEditing(null);
    const usedIds = new Set(budgets.map((b) => b.category_id));
    const firstUnused =
      expenseCategories.find((c) => !usedIds.has(c.id))?.id ||
      expenseCategories[0]?.id ||
      "";
    setCategoryId(firstUnused);
    setAmount("");
    setCurrency(baseCurrency);
    setPeriod("monthly");
    setRollover(false);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (b: Budget) => {
    setEditing(b);
    setCategoryId(b.category_id);
    setAmount(String(b.amount));
    setCurrency(b.currency);
    setPeriod(b.period);
    setRollover(Boolean(b.rollover));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !categoryId) return;
    const numAmt = Number(amount);
    if (!numAmt || numAmt <= 0) {
      setFormError(t("errValidAmount"));
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        user_id: user.id,
        category_id: categoryId,
        amount: numAmt,
        currency,
        period,
        rollover,
      };
      if (editing) {
        const { error } = await supabase
          .from("budgets")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("budgets").insert(payload);
        if (error) throw error;
      }
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      const msg = (err as { message?: string })?.message || "Failed to save";
      const code = (err as { code?: string })?.code;
      setFormError(code ? `${msg} (${code})` : msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    setFormError(null);
    try {
      const { error } = await supabase.from("budgets").delete().eq("id", id);
      if (error) throw error;
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      const msg = (err as { message?: string })?.message || "Failed to delete";
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {t("navBudgets")}
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            {t("budgetsSubtitle")}
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white text-sm font-medium px-3.5 py-2.5 transition-all shadow-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>{t("addBudget")}</span>
        </button>
      </div>

      {/* Overview Banner */}
      <div className="rounded-2xl bg-card border border-card-border p-5 mb-6 animate-fade-up">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
          <div>
            <p className="text-xs text-muted mb-1">{t("totalBudgeted")}</p>
            <p className="text-2xl font-bold tabular-nums">
              {formatMoney(totals.budgeted, baseCurrency)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted mb-1">{t("totalSpent")}</p>
            <p className="text-2xl font-bold tabular-nums text-rose-500">
              {formatMoney(totals.spent, baseCurrency)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted mb-1">
              {totals.remaining >= 0 ? t("remaining") : t("overBudget")}
            </p>
            <p
              className={`text-2xl font-bold tabular-nums ${
                totals.remaining >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-500"
              }`}
            >
              {formatMoney(Math.abs(totals.remaining), baseCurrency)}
            </p>
          </div>
        </div>

        <div className="h-2.5 w-full rounded-full bg-muted-bg overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              totals.pct >= 100
                ? "bg-rose-500"
                : totals.pct >= 75
                ? "bg-amber-500"
                : "bg-emerald-500"
            }`}
            style={{ width: `${Math.min(100, totals.pct)}%` }}
          />
        </div>
      </div>

      {/* Category Budget Cards */}
      {budgetRows.length === 0 ? (
        <div className="rounded-2xl bg-card border border-card-border p-12 text-center animate-fade-up">
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-3">
            <PieChart className="h-6 w-6" />
          </div>
          <p className="text-sm text-muted mb-4">{t("noBudgetsYet")}</p>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-4 py-2.5 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t("createFirstBudget")}
          </button>
        </div>
      ) : (
        <div
          className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-fade-up"
          style={{ animationDelay: "70ms" }}
        >
          {budgetRows.map((row) => {
            const Icon = getIconComponent(row.category?.icon);
            const catColor = row.category?.color || "#64748b";
            const isOver = row.pct >= 100;
            const isWarn = row.pct >= 75 && row.pct < 100;
            const barColor = isOver
              ? "bg-rose-500"
              : isWarn
              ? "bg-amber-500"
              : "bg-emerald-500";

            return (
              <div
                key={row.budget.id}
                onClick={() => openEdit(row.budget)}
                className="group rounded-2xl bg-card border border-card-border hover:border-emerald-500/40 p-5 card-interactive cursor-pointer"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="h-10 w-10 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: catColor }}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold">
                          {row.category?.name || t("uncategorized")}
                        </h3>
                        {row.budget.rollover && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-indigo-500/10 text-indigo-500">
                            <RefreshCw className="h-2.5 w-2.5" />
                            {t("rolloverBadge")}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted tabular-nums mt-0.5">
                        {formatMoney(row.spent, baseCurrency)} /{" "}
                        {formatMoney(row.effectiveLimit, baseCurrency)}
                        {row.budget.rollover && row.rolloverDelta !== 0 && (
                          <span className="ml-1.5 text-[11px] text-indigo-500">
                            ({t("rolloverAdjusted")}{" "}
                            {formatMoney(row.rolloverDelta, baseCurrency, {
                              showSign: true,
                            })}
                            )
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {isOver && (
                      <AlertTriangle className="h-4 w-4 text-rose-500" />
                    )}
                    <Pencil className="h-3.5 w-3.5 text-muted opacity-0 group-hover:opacity-100 transition" />
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-2 w-full rounded-full bg-muted-bg overflow-hidden mb-3">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                    style={{ width: `${Math.min(100, row.pct)}%` }}
                  />
                </div>

                {/* Footer Metrics */}
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={`font-semibold tabular-nums ${
                      isOver
                        ? "text-rose-500"
                        : isWarn
                        ? "text-amber-500"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {isOver
                      ? `${t("overBudget")} ${formatMoney(
                          Math.abs(row.remaining),
                          baseCurrency
                        )}`
                      : `${t("remaining")} ${formatMoney(
                          row.remaining,
                          baseCurrency
                        )}`}
                  </span>
                  <span className="text-muted tabular-nums">
                    {isOver
                      ? `${Math.round(row.pct)}%`
                      : `${t("perDayLeft")} ${formatMoney(
                          row.perDay,
                          baseCurrency
                        )}`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Budget Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4 animate-backdrop-in"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-card border border-card-border p-6 shadow-2xl animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-semibold">
                {editing ? t("editBudget") : t("addBudget")}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl text-muted hover:bg-muted-bg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 px-3.5 py-2.5 text-xs text-rose-500">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  {t("category")}
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="">{t("selectCategory")}</option>
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("budgetAmount")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="5000"
                    className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("currency")}
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} ({c.symbol})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  {t("budgetPeriod")}
                </label>
                <select
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as BudgetPeriod)}
                  className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="monthly">{t("periodMonthly")}</option>
                  <option value="weekly">{t("periodWeekly")}</option>
                  <option value="yearly">{t("periodYearly")}</option>
                </select>
              </div>

              <label className="flex items-center gap-3 rounded-xl border border-card-border bg-muted-bg/40 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rollover}
                  onChange={(e) => setRollover(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600 rounded"
                />
                <span className="text-xs font-medium">
                  {t("rolloverLabel")}
                </span>
              </label>

              <div className="flex gap-2 pt-2">
                {editing && (
                  <button
                    type="button"
                    onClick={() => handleDelete(editing.id)}
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 px-3.5 py-2.5 text-sm font-medium transition cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                    {t("delete")}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium py-2.5 text-sm transition cursor-pointer"
                >
                  {saving ? t("saving") : t("save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
