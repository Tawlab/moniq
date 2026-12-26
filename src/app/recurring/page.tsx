"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  List,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { getSupabase } from "@/lib/supabase";
import { CURRENCIES, formatMoney, getApproxRate } from "@/lib/currency";
import {
  computeMonthlyEquivalent,
  formatScheduleRule,
  getBillStatus,
} from "@/lib/recurring";
import { getIconComponent } from "@/lib/icons";
import type { RecurringBill, RecurringFrequency } from "@/lib/types";

export default function RecurringPage() {
  const {
    user,
    accounts,
    categories,
    recurringBills,
    dueAlerts,
    baseCurrency,
    payRecurringBill,
    refreshData,
  } = useMoniq();
  const { locale, t } = useLanguage();
  const supabase = getSupabase();

  const [view, setView] = useState<"list" | "calendar">("list");
  const [todayIso, setTodayIso] = useState("");
  const [calMonth, setCalMonth] = useState<{ year: number; month: number } | null>(
    null
  );
  const [payingId, setPayingId] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringBill | null>(null);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(baseCurrency);
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [frequency, setFrequency] = useState<RecurringFrequency>("monthly");
  const [intervalValue, setIntervalValue] = useState("1");
  const [dayOfMonth, setDayOfMonth] = useState("25");
  const [nextDueDate, setNextDueDate] = useState("");
  const [remindBefore, setRemindBefore] = useState("3");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const now = new Date();
    setTodayIso(now.toISOString().slice(0, 10));
    setCalMonth({ year: now.getFullYear(), month: now.getMonth() });
  }, []);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type]
  );

  const monthlyCommitment = useMemo(() => {
    let sum = 0;
    for (const bill of recurringBills) {
      if (!bill.is_active || bill.type !== "expense") continue;
      const rate = getApproxRate(bill.currency, baseCurrency);
      sum += computeMonthlyEquivalent(bill) * rate;
    }
    return sum;
  }, [recurringBills, baseCurrency]);

  const enrichedBills = useMemo(() => {
    if (!todayIso) return [];
    return recurringBills.map((bill) => ({
      bill,
      ...getBillStatus(bill, todayIso),
    }));
  }, [recurringBills, todayIso]);

  const groupedList = useMemo(() => {
    const overdue = enrichedBills.filter(
      (x) => x.bill.is_active && (x.status === "overdue" || x.status === "due_today")
    );
    const soon = enrichedBills.filter(
      (x) => x.bill.is_active && x.status === "due_soon"
    );
    const upcoming = enrichedBills.filter(
      (x) => !x.bill.is_active || x.status === "upcoming"
    );
    return [
      { key: "overdue", title: `${t("overdue")} / ${t("dueToday")}`, items: overdue },
      { key: "soon", title: t("dueSoon"), items: soon },
      { key: "upcoming", title: t("upcoming"), items: upcoming },
    ].filter((g) => g.items.length > 0);
  }, [enrichedBills, t]);

  // Calendar grid days
  const calendarDays = useMemo(() => {
    if (!calMonth) return [];
    const firstDay = new Date(calMonth.year, calMonth.month, 1).getDay();
    const totalDays = new Date(calMonth.year, calMonth.month + 1, 0).getDate();
    const prefix = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, "0")}`;

    const billsByDay = new Map<number, RecurringBill[]>();
    for (const bill of recurringBills) {
      if (!bill.is_active) continue;
      if (bill.next_due_date.startsWith(prefix)) {
        const d = Number(bill.next_due_date.slice(8, 10));
        const arr = billsByDay.get(d) || [];
        arr.push(bill);
        billsByDay.set(d, arr);
      } else if (bill.frequency === "monthly" && bill.day_of_month) {
        const d = Math.min(bill.day_of_month, totalDays);
        const arr = billsByDay.get(d) || [];
        if (!arr.some((b) => b.id === bill.id)) {
          arr.push(bill);
          billsByDay.set(d, arr);
        }
      }
    }

    const cells: { day: number | null; bills: RecurringBill[] }[] = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, bills: [] });
    for (let d = 1; d <= totalDays; d++) {
      cells.push({ day: d, bills: billsByDay.get(d) || [] });
    }
    return cells;
  }, [calMonth, recurringBills]);

  const openNew = () => {
    setEditing(null);
    setTitle("");
    setType("expense");
    setAmount("");
    setCurrency(baseCurrency);
    setAccountId(accounts[0]?.id || "");
    setCategoryId("");
    setFrequency("monthly");
    setIntervalValue("1");
    setDayOfMonth(String(new Date().getDate()));
    setNextDueDate(new Date().toISOString().slice(0, 10));
    setRemindBefore("3");
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (bill: RecurringBill) => {
    setEditing(bill);
    setTitle(bill.title);
    setType(bill.type);
    setAmount(String(bill.amount));
    setCurrency(bill.currency);
    setAccountId(bill.account_id || "");
    setCategoryId(bill.category_id || "");
    setFrequency(bill.frequency);
    setIntervalValue(String(bill.interval_value || 1));
    setDayOfMonth(
      bill.day_of_month ? String(bill.day_of_month) : bill.next_due_date.slice(8, 10)
    );
    setNextDueDate(bill.next_due_date);
    setRemindBefore(String(bill.remind_days_before ?? 3));
    setIsActive(bill.is_active);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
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
        title: title.trim(),
        type,
        amount: numAmt,
        currency,
        account_id: accountId || null,
        category_id: categoryId || null,
        frequency,
        interval_value: Math.max(1, Number(intervalValue) || 1),
        day_of_month:
          frequency === "monthly"
            ? Math.min(31, Math.max(1, Number(dayOfMonth) || 1))
            : null,
        next_due_date: nextDueDate,
        remind_days_before: Math.max(0, Number(remindBefore) || 0),
        is_active: isActive,
      };

      if (editing) {
        const { error } = await supabase
          .from("recurring_bills")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("recurring_bills")
          .insert(payload);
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
      const { error } = await supabase
        .from("recurring_bills")
        .delete()
        .eq("id", id);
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

  const handlePay = async (bill: RecurringBill) => {
    setPayingId(bill.id);
    try {
      await payRecurringBill(bill);
    } finally {
      setPayingId(null);
    }
  };

  const shiftMonth = (delta: number) => {
    if (!calMonth) return;
    const d = new Date(calMonth.year, calMonth.month + delta, 1);
    setCalMonth({ year: d.getFullYear(), month: d.getMonth() });
  };

  const dayHeaders =
    locale === "th"
      ? ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"]
      : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return (
    <AppShell>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {t("navRecurring")}
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            {t("recurringSubtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-card border border-card-border">
            <button
              type="button"
              onClick={() => setView("list")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                view === "list"
                  ? "bg-emerald-600 text-white"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              {t("viewList")}
            </button>
            <button
              type="button"
              onClick={() => setView("calendar")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                view === "calendar"
                  ? "bg-emerald-600 text-white"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              {t("viewCalendar")}
            </button>
          </div>

          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white text-sm font-medium px-3.5 py-2 transition-all shadow-sm cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{t("addBill")}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-6 animate-fade-up">
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <p className="text-xs text-muted mb-1">{t("monthlyCommitment")}</p>
          <p className="text-2xl font-bold tabular-nums text-rose-500">
            {formatMoney(monthlyCommitment, baseCurrency)}
          </p>
        </div>
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <p className="text-xs text-muted mb-1">{t("dueAlertsCount")}</p>
          <p
            className={`text-2xl font-bold tabular-nums ${
              dueAlerts.length > 0 ? "text-amber-500" : "text-emerald-500"
            }`}
          >
            {dueAlerts.length}
          </p>
        </div>
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 card-interactive">
          <p className="text-xs text-muted mb-1">{t("activeBillsCount")}</p>
          <p className="text-2xl font-bold tabular-nums">
            {recurringBills.filter((b) => b.is_active).length}
          </p>
        </div>
      </div>

      {/* Empty State */}
      {recurringBills.length === 0 ? (
        <div className="rounded-2xl bg-card border border-card-border p-12 text-center animate-fade-up">
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-3">
            <CalendarClock className="h-6 w-6" />
          </div>
          <p className="text-sm text-muted mb-4">{t("noBillsYet")}</p>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-4 py-2.5 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t("createFirstBill")}
          </button>
        </div>
      ) : view === "list" ? (
        /* LIST VIEW */
        <div className="space-y-6 animate-fade-up">
          {groupedList.map((group) => (
            <section key={group.key}>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted mb-3">
                {group.title}
              </h2>
              <div className="space-y-3">
                {group.items.map(({ bill, status, daysDiff }) => {
                  const cat = bill.category_id
                    ? categoryMap.get(bill.category_id)
                    : null;
                  const acc = bill.account_id
                    ? accountMap.get(bill.account_id)
                    : null;
                  const Icon = getIconComponent(cat?.icon);
                  const badgeText =
                    status === "overdue"
                      ? `${t("overdueDays")} ${Math.abs(daysDiff)} ${t("daysUnit")}`
                      : status === "due_today"
                      ? t("dueToday")
                      : `${t("dueInDays")} ${daysDiff} ${t("daysUnit")}`;

                  return (
                    <div
                      key={bill.id}
                      className={`rounded-2xl bg-card border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 card-interactive ${
                        !bill.is_active
                          ? "opacity-55 border-card-border"
                          : status === "overdue" || status === "due_today"
                          ? "border-rose-500/40"
                          : status === "due_soon"
                          ? "border-amber-500/40"
                          : "border-card-border"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="h-10 w-10 rounded-xl flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: cat?.color || "#6366f1" }}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-semibold truncate">
                              {bill.title}
                            </h3>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                status === "overdue" || status === "due_today"
                                  ? "bg-rose-500/15 text-rose-500"
                                  : status === "due_soon"
                                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                  : "bg-muted-bg text-muted"
                              }`}
                            >
                              {badgeText}
                            </span>
                          </div>
                          <p className="text-xs text-muted mt-0.5 truncate">
                            {formatScheduleRule(bill, locale)} · {bill.next_due_date}
                            {acc ? ` · ${acc.name}` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3">
                        <span
                          className={`text-base font-bold tabular-nums ${
                            bill.type === "income"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-foreground"
                          }`}
                        >
                          {bill.type === "income" ? "+" : "-"}
                          {formatMoney(bill.amount, bill.currency)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={payingId === bill.id}
                            onClick={() => handlePay(bill)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium px-3 py-2 transition cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {bill.type === "income"
                              ? t("markReceived")
                              : t("markPaid")}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(bill)}
                            className="p-2 rounded-xl border border-card-border text-muted hover:text-foreground hover:bg-muted-bg transition cursor-pointer"
                            title={t("edit")}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        /* CALENDAR VIEW */
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5 animate-fade-up">
          {calMonth && (
            <>
              <div className="flex items-center justify-between mb-4">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-2 rounded-xl border border-card-border hover:bg-muted-bg cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <h2 className="text-sm sm:text-base font-semibold">
                  {new Date(calMonth.year, calMonth.month, 1).toLocaleDateString(
                    locale === "th" ? "th-TH" : "en-US",
                    { month: "long", year: "numeric" }
                  )}
                </h2>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-2 rounded-xl border border-card-border hover:bg-muted-bg cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-muted mb-2">
                {dayHeaders.map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1 sm:gap-2">
                {calendarDays.map((cell, idx) => (
                  <div
                    key={idx}
                    className={`min-h-[72px] sm:min-h-[90px] rounded-xl border p-1.5 ${
                      cell.day
                        ? "border-card-border bg-background/50"
                        : "border-transparent"
                    }`}
                  >
                    {cell.day && (
                      <>
                        <div className="text-[11px] font-semibold text-muted mb-1">
                          {cell.day}
                        </div>
                        <div className="space-y-1">
                          {cell.bills.map((bill) => (
                            <button
                              key={bill.id}
                              type="button"
                              onClick={() => openEdit(bill)}
                              className={`w-full text-left truncate rounded-md px-1.5 py-0.5 text-[10px] font-medium cursor-pointer transition ${
                                bill.type === "income"
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                  : "bg-rose-500/15 text-rose-500"
                              }`}
                            >
                              {bill.title}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Dynamic Schedule Add/Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4 animate-backdrop-in"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-card border border-card-border p-6 shadow-2xl animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-semibold">
                {editing ? t("editBill") : t("addBill")}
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
              {/* Type */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-muted-bg rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setType("expense");
                    setCategoryId("");
                  }}
                  className={`py-2 text-xs font-medium rounded-lg transition cursor-pointer ${
                    type === "expense"
                      ? "bg-rose-500 text-white shadow-sm"
                      : "text-muted"
                  }`}
                >
                  {t("expense")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType("income");
                    setCategoryId("");
                  }}
                  className={`py-2 text-xs font-medium rounded-lg transition cursor-pointer ${
                    type === "income"
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-muted"
                  }`}
                >
                  {t("income")}
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  {t("billTitle")}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t("billTitlePlaceholder")}
                  className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("budgetAmount")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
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

              {/* Dynamic Repeat Rule */}
              <div className="rounded-xl border border-card-border bg-muted-bg/40 p-3.5 space-y-3">
                <label className="block text-xs font-semibold text-foreground">
                  {t("repeatEvery")}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min="1"
                    max="99"
                    value={intervalValue}
                    onChange={(e) => setIntervalValue(e.target.value)}
                    className="rounded-xl border border-card-border bg-background px-3 py-2 text-sm text-center font-semibold tabular-nums outline-none focus:border-emerald-500"
                  />
                  <select
                    value={frequency}
                    onChange={(e) =>
                      setFrequency(e.target.value as RecurringFrequency)
                    }
                    className="col-span-2 rounded-xl border border-card-border bg-background px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    <option value="monthly">{t("freqMonthly")}</option>
                    <option value="weekly">{t("freqWeekly")}</option>
                    <option value="daily">{t("freqDaily")}</option>
                    <option value="yearly">{t("freqYearly")}</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {frequency === "monthly" && (
                    <div>
                      <label className="block text-[11px] font-medium text-muted mb-1">
                        {t("dayOfMonth")}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={dayOfMonth}
                        onChange={(e) => setDayOfMonth(e.target.value)}
                        className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-500"
                      />
                    </div>
                  )}
                  <div className={frequency === "monthly" ? "" : "col-span-2"}>
                    <label className="block text-[11px] font-medium text-muted mb-1">
                      {t("remindBefore")}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="30"
                      value={remindBefore}
                      onChange={(e) => setRemindBefore(e.target.value)}
                      className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("nextDueDate")}
                  </label>
                  <input
                    type="date"
                    required
                    value={nextDueDate}
                    onChange={(e) => setNextDueDate(e.target.value)}
                    className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("account")}
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                  >
                    <option value="">{t("optional")}</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.currency})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  {t("category")}
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="">{t("selectCategory")}</option>
                  {filteredCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-3 rounded-xl border border-card-border bg-muted-bg/40 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600 rounded"
                />
                <span className="text-xs font-medium">{t("billActive")}</span>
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
