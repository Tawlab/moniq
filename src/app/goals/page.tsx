"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Pencil,
  Plus,
  Target,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";
import { getSupabase } from "@/lib/supabase";
import { useToday } from "@/lib/browserState";
import { CURRENCIES, formatMoney, getCurrencyInfo } from "@/lib/currency";
import { errorMessage } from "@/lib/errors";
import type { Goal } from "@/lib/types";

export default function GoalsPage() {
  const { user, goals, baseCurrency, privacyMode, getRate, refreshData } =
    useMoniq();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const supabase = getSupabase();

  const now = useToday();

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [currentAmount, setCurrentAmount] = useState("0");
  const [currency, setCurrency] = useState(baseCurrency);
  const [deadline, setDeadline] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Quick Top-Up Modal
  const [topUpGoal, setTopUpGoal] = useState<Goal | null>(null);
  const [topUpValue, setTopUpValue] = useState("");

  const totals = useMemo(() => {
    let target = 0;
    let saved = 0;
    for (const g of goals) {
      const rate = getRate(g.currency, baseCurrency);
      target += Number(g.target_amount) * rate;
      saved += Number(g.current_amount) * rate;
    }
    const pct = target > 0 ? Math.min(100, (saved / target) * 100) : 0;
    return { target, saved, pct };
  }, [goals, baseCurrency, getRate]);

  const openNew = () => {
    setEditing(null);
    setName("");
    setTargetAmount("");
    setCurrentAmount("0");
    setCurrency(baseCurrency);
    setDeadline("");
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (g: Goal) => {
    setEditing(g);
    setName(g.name);
    setTargetAmount(String(g.target_amount));
    setCurrentAmount(String(g.current_amount));
    setCurrency(g.currency);
    setDeadline(g.deadline || "");
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;
    const numTarget = Number(targetAmount);
    if (!numTarget || numTarget <= 0) {
      setFormError(t("errValidAmount"));
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        user_id: user.id,
        name: name.trim(),
        target_amount: numTarget,
        current_amount: Math.max(0, Number(currentAmount) || 0),
        currency,
        deadline: deadline || null,
      };
      if (editing) {
        const { error } = await supabase
          .from("goals")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("goals").insert(payload);
        if (error) throw error;
      }
      await refreshData();
      showToast({ message: t("toastSaved"), variant: "success" });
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
    try {
      const { error } = await supabase.from("goals").delete().eq("id", id);
      if (error) throw error;
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      setFormError(errorMessage(err, t("deleteFailed")));
    } finally {
      setSaving(false);
    }
  };

  const handleTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topUpGoal) return;
    const addAmt = Number(topUpValue);
    if (!addAmt || addAmt <= 0) return;

    setSaving(true);
    try {
      const nextAmt = Number(topUpGoal.current_amount) + addAmt;
      const { error } = await supabase
        .from("goals")
        .update({ current_amount: nextAmt })
        .eq("id", topUpGoal.id);
      if (error) throw error;
      await refreshData();
      showToast({ message: t("toastSaved"), variant: "success" });
      setTopUpGoal(null);
      setTopUpValue("");
    } catch (err) {
      showToast({
        message: errorMessage(err, t("saveFailed")),
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const getMonthlyNeeded = (g: Goal): number | null => {
    if (!g.deadline || !now) return null;
    const remain = Number(g.target_amount) - Number(g.current_amount);
    if (remain <= 0) return 0;
    const [y, m, d] = g.deadline.split("-").map(Number);
    const end = new Date(y, (m || 1) - 1, d || 1);
    const months = Math.max(
      1,
      (end.getFullYear() - now.getFullYear()) * 12 +
        (end.getMonth() - now.getMonth())
    );
    return remain / months;
  };

  return (
    <AppShell>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {t("navGoals")}
          </h1>
          <p className="text-xs sm:text-sm text-muted">{t("goalsSubtitle")}</p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white text-sm font-medium px-3.5 py-2.5 transition-all shadow-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>{t("addGoal")}</span>
        </button>
      </div>

      {/* KPI Banner */}
      <div className="rounded-2xl bg-card border border-card-border p-5 mb-6 animate-fade-up">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
          <div>
            <p className="text-xs text-muted mb-1">{t("totalSaved")}</p>
            <p className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatMoney(totals.saved, baseCurrency, { masked: privacyMode })}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted mb-1">{t("totalTarget")}</p>
            <p className="text-2xl font-bold tabular-nums">
              {formatMoney(totals.target, baseCurrency, { masked: privacyMode })}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted mb-1">{t("overallProgress")}</p>
            <p className="text-2xl font-bold tabular-nums text-indigo-500">
              {Math.round(totals.pct)}%
            </p>
          </div>
        </div>
        <div className="h-2.5 w-full rounded-full bg-muted-bg overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
            style={{ width: `${totals.pct}%` }}
          />
        </div>
      </div>

      {/* Goals Grid */}
      {goals.length === 0 ? (
        <div className="rounded-2xl bg-card border border-card-border p-12 text-center animate-fade-up">
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-3">
            <Target className="h-6 w-6" />
          </div>
          <p className="text-sm text-muted mb-4">{t("noGoalsYet")}</p>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-4 py-2.5 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t("createFirstGoal")}
          </button>
        </div>
      ) : (
        <div
          className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-fade-up"
          style={{ animationDelay: "70ms" }}
        >
          {goals.map((g) => {
            const pct =
              Number(g.target_amount) > 0
                ? Math.min(
                    100,
                    (Number(g.current_amount) / Number(g.target_amount)) * 100
                  )
                : 0;
            const completed = pct >= 100;
            const monthlyNeeded = getMonthlyNeeded(g);

            return (
              <div
                key={g.id}
                className="rounded-2xl bg-card border border-card-border p-5 card-interactive flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                          completed
                            ? "bg-emerald-500 text-white"
                            : "bg-emerald-500/10 text-emerald-500"
                        }`}
                      >
                        {completed ? (
                          <CheckCircle2 className="h-5 w-5" />
                        ) : (
                          <Target className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold truncate">
                          {g.name}
                        </h3>
                        <p className="text-xs text-muted">
                          {g.deadline ? `📅 ${g.deadline}` : g.currency}
                          {completed && (
                            <span className="ml-2 text-emerald-500 font-semibold">
                              · {t("goalCompleted")}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openEdit(g)}
                      className="p-2 rounded-xl text-muted hover:text-foreground hover:bg-muted-bg transition cursor-pointer"
                      title={t("edit")}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-xl font-bold tabular-nums">
                      {formatMoney(g.current_amount, g.currency, {
                        masked: privacyMode,
                      })}
                    </span>
                    <span className="text-xs text-muted tabular-nums">
                      /{" "}
                      {formatMoney(g.target_amount, g.currency, {
                        masked: privacyMode,
                      })}{" "}
                      ({Math.round(pct)}%)
                    </span>
                  </div>

                  <div className="h-2 w-full rounded-full bg-muted-bg overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-card-border">
                  <div className="text-xs text-muted">
                    {monthlyNeeded != null && monthlyNeeded > 0 ? (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                        {t("needPerMonth")}{" "}
                        <strong className="text-foreground">
                          {formatMoney(monthlyNeeded, g.currency, {
                            masked: privacyMode,
                          })}
                        </strong>
                      </span>
                    ) : (
                      <span>&nbsp;</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setTopUpGoal(g);
                      setTopUpValue("");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium px-3 py-1.5 transition cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t("topUpGoal")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Top-Up Modal */}
      {topUpGoal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4 animate-backdrop-in"
          onClick={() => setTopUpGoal(null)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-card border border-card-border p-6 shadow-2xl animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold truncate">
                {t("topUpGoal")}: {topUpGoal.name}
              </h2>
              <button
                type="button"
                onClick={() => setTopUpGoal(null)}
                className="p-2 rounded-xl text-muted hover:bg-muted-bg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleTopUp} className="space-y-4">
              <div className="rounded-xl bg-muted-bg/60 border border-card-border px-3.5 py-2.5 flex items-center gap-2">
                <span className="text-xl font-bold text-muted">
                  {getCurrencyInfo(topUpGoal.currency).symbol}
                </span>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  autoFocus
                  value={topUpValue}
                  onChange={(e) => setTopUpValue(e.target.value)}
                  placeholder="1000"
                  className="w-full bg-transparent text-2xl font-bold tabular-nums outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[500, 1000, 5000, 10000].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setTopUpValue(String(val))}
                    className="px-2.5 py-1 rounded-lg border border-card-border bg-muted-bg/40 text-xs font-semibold tabular-nums hover:border-emerald-500 transition cursor-pointer"
                  >
                    +{val.toLocaleString()}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium py-2.5 text-sm transition cursor-pointer"
              >
                {saving ? t("saving") : t("topUpGoal")}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Goal Modal */}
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
                {editing ? t("editGoal") : t("addGoal")}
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
                  {t("goalName")}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("goalNamePlaceholder")}
                  className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("targetAmount")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    required
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    placeholder="100000"
                    className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("savedSoFar")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={currentAmount}
                    onChange={(e) => setCurrentAmount(e.target.value)}
                    className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("currency")}
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} ({c.symbol})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("goalDeadline")}
                  </label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none"
                  />
                </div>
              </div>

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
