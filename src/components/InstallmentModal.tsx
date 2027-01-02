"use client";

import { useMemo, useState } from "react";
import { Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import {
  useMoniq,
  type InstallmentFormState,
} from "@/context/MoniqContext";
import { useToast } from "@/context/ToastContext";
import { dayInMonth, getTodayIso, parseIsoDate } from "@/lib/date";
import { saveInstallmentPlan } from "@/lib/db";
import { errorMessage } from "@/lib/errors";
import {
  computeSchedule,
  MAX_INSTALLMENTS,
  monthlyDates,
  resolveRowAmounts,
  round2,
  type SolveFor,
} from "@/lib/installment";
import { getSupabase } from "@/lib/supabase";
import type { InterestType } from "@/lib/types";

interface Row {
  amount: string;
  /** Set when the row is a percentage of the total instead of an amount. */
  pct: string | null;
  date: string;
  paidBefore: boolean;
  /** Paid in the app: has a transaction, so it cannot be changed here. */
  locked: boolean;
}

const sum = (values: number[]) => round2(values.reduce((s, n) => s + n, 0));
const text = (value: number | null | undefined) =>
  value == null ? "" : String(value);

const INPUT =
  "w-full min-w-0 rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500 read-only:opacity-70";
const SMALL_INPUT =
  "min-w-0 rounded-lg border bg-background px-2 py-1.5 text-xs outline-none focus:border-emerald-500 disabled:opacity-60";
const LABEL = "block text-xs font-medium text-muted mb-1";

export function InstallmentModal() {
  const { user, installmentForm } = useMoniq();
  if (!user || !installmentForm) return null;
  // Mounted per opening, so a data refresh never resets the form.
  return <InstallmentForm {...installmentForm} />;
}

function initialRows({ plan, draft }: InstallmentFormState): Row[] | null {
  if (plan) {
    return plan.items.map((i) => ({
      amount: String(i.amount),
      pct: null,
      date: i.due_date,
      paidBefore: i.paid_before,
      locked: i.transaction_id !== null,
    }));
  }
  if (!draft.rows) return null;
  const usesPct = draft.rows.some((r) => r.pct !== null);
  return draft.rows.map((r, i) => ({
    amount: text(r.amount),
    pct: usesPct && r.amount === null ? text(r.pct) : null,
    date: r.date ?? "",
    paidBefore: i < (draft.paidCount ?? 0),
    locked: false,
  }));
}

function InstallmentForm({ plan, draft }: InstallmentFormState) {
  const {
    accounts,
    categories,
    baseCurrency,
    lastAccountId,
    closeInstallment,
    refreshData,
    money,
  } = useMoniq();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const supabase = getSupabase();
  const byVoice = Boolean(draft.transcript);

  const [title, setTitle] = useState(plan?.title ?? draft.title ?? "");
  const [accountId, setAccountId] = useState(() => {
    if (plan) return plan.account_id ?? "";
    if (draft.accountId) return draft.accountId;
    if (byVoice) return "";
    return (
      (accounts.find((a) => a.id === lastAccountId) ?? accounts[0])?.id ?? ""
    );
  });
  const [categoryId, setCategoryId] = useState(
    plan?.category_id ?? draft.categoryId ?? ""
  );
  const [principal, setPrincipal] = useState(
    text(plan?.principal ?? draft.principal)
  );
  const [count, setCount] = useState(text(draft.count));
  const [per, setPer] = useState(text(draft.per));
  const [solveFor, setSolveFor] = useState<SolveFor>(draft.solveFor ?? "per");
  const [interestType, setInterestType] = useState<InterestType>(
    plan?.interest_type ?? draft.interestType ?? "none"
  );
  const [rate, setRate] = useState(
    text(plan ? Number(plan.interest_rate) || null : draft.rate)
  );
  const [firstDate, setFirstDate] = useState(
    () => plan?.items[0]?.due_date ?? draft.firstDate ?? (byVoice ? "" : getTodayIso())
  );
  const [anchorDay, setAnchorDay] = useState(draft.anchorDay ?? null);
  const [paidCount, setPaidCount] = useState(text(draft.paidCount || null));
  // Null while the schedule follows the figures above; set once a row is edited
  const [customRows, setCustomRows] = useState<Row[] | null>(() =>
    initialRows({ plan, draft })
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const account = accounts.find((a) => a.id === accountId);
  const currency = account?.currency ?? plan?.currency ?? baseCurrency;
  const hasLocked = customRows?.some((r) => r.locked) ?? false;

  const schedule = useMemo(
    () =>
      computeSchedule({
        solveFor: customRows ? "per" : solveFor,
        principal: Number(principal) || 0,
        count: customRows ? customRows.length : Number(count) || 0,
        per: Number(per) || 0,
        interestType,
        rate: Number(rate) || 0,
      }),
    [customRows, solveFor, principal, count, per, interestType, rate]
  );

  const rows = useMemo<Row[]>(() => {
    if (customRows) return customRows;
    if (!schedule) return [];
    const dates = monthlyDates(firstDate, schedule.count, anchorDay);
    return schedule.amounts.map((amount, i) => ({
      amount: String(amount),
      pct: null,
      date: dates[i],
      paidBefore: i < (Number(paidCount) || 0),
      locked: false,
    }));
  }, [customRows, schedule, firstDate, anchorDay, paidCount]);

  const price = customRows
    ? Number(principal) || 0
    : schedule?.principal ?? (Number(principal) || 0);
  /** What all instalments should add up to, interest included. */
  const target = schedule ? sum(schedule.amounts) : price;
  const amounts = resolveRowAmounts(rows, target);
  const total = sum(amounts);
  const gap = interestType === "none" ? round2(price - total) : 0;
  const pctMode = rows.some((r) => r.pct !== null);

  const figuresGiven =
    (solveFor === "principal" || Number(principal) > 0) &&
    (solveFor === "count" || Number(count) > 0) &&
    (solveFor === "per" || Number(per) > 0);

  const updateRow = (index: number, patch: Partial<Row>) =>
    setRows(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  const setRows = (next: Row[]) => {
    if (!customRows) {
      // The price may have been the figure being worked out
      setPrincipal(text(price || null));
    }
    setCustomRows(next);
  };

  const showAs = (asPct: boolean) => {
    if (asPct === pctMode) return;
    if (!asPct) {
      setRows(
        rows.map((r, i) => ({
          ...r,
          amount: text(amounts[i] || null),
          pct: null,
        }))
      );
      return;
    }
    const pcts = amounts.map((a) => (target > 0 ? round2((a / target) * 100) : 0));
    // Rounding goes to the last row, so a full split stays at exactly 100%
    if (Math.abs(total - target) < 0.01) {
      pcts[pcts.length - 1] = round2(100 - sum(pcts.slice(0, -1)));
    }
    setRows(
      rows.map((r, i) => ({ ...r, pct: r.locked ? null : text(pcts[i]) }))
    );
  };

  const addRow = () => {
    const last = rows[rows.length - 1];
    let date = "";
    if (last?.date) {
      const d = parseIsoDate(last.date);
      date = dayInMonth(d.getFullYear(), d.getMonth() + 1, anchorDay ?? d.getDate());
    }
    setRows([
      ...rows,
      {
        amount: gap > 0 ? String(gap) : "",
        pct: pctMode ? "" : null,
        date,
        paidBefore: false,
        locked: false,
      },
    ]);
  };

  const spreadEvenly = () => {
    if (!hasLocked) {
      setCount(String(rows.length));
      setSolveFor("per");
      setFirstDate(rows[0]?.date ?? firstDate);
      setPaidCount(text(rows.filter((r) => r.paidBefore).length || null));
      setCustomRows(null);
      return;
    }
    const fixed = (r: Row) => r.locked || r.paidBefore;
    const open = rows.filter((r) => !fixed(r)).length;
    const left = round2(
      target - sum(amounts.filter((_, i) => fixed(rows[i])))
    );
    if (!open || left <= 0) return;
    const each = round2(left / open);
    let seen = 0;
    setRows(
      rows.map((r) => {
        if (fixed(r)) return r;
        seen += 1;
        const amount = seen === open ? round2(left - each * (open - 1)) : each;
        return { ...r, pct: null, amount: String(amount) };
      })
    );
  };

  /** Green: filled in from voice. Amber: still missing after voice entry. */
  const border = (value: string, heard = value !== "") =>
    !byVoice
      ? "border-card-border"
      : value === ""
      ? "border-amber-500 ring-1 ring-amber-500/40"
      : heard
      ? "border-emerald-500"
      : "border-card-border";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = !title.trim()
      ? t("errPlanTitle")
      : !account
      ? t("errSelectAccount")
      : !(price > 0)
      ? t("errValidAmount")
      : rows.length === 0 || rows.some((r, i) => !(amounts[i] > 0) || !r.date)
      ? t("errPlanRows")
      : interestType === "none" && Math.abs(gap) > 0.005
      ? t("errPlanSum")
      : total < price - 0.005
      ? t("errPlanBelowPrincipal")
      : null;
    setError(problem);
    if (problem) return;

    setSaving(true);
    try {
      await saveInstallmentPlan(
        supabase,
        plan?.id ?? null,
        {
          title: title.trim(),
          account_id: accountId,
          category_id: categoryId || null,
          currency,
          principal: price,
          interest_type: interestType,
          interest_rate: interestType === "none" ? 0 : Number(rate) || 0,
        },
        rows.flatMap((r, i) =>
          r.locked
            ? []
            : [{ due_date: r.date, amount: amounts[i], paid_before: r.paidBefore }]
        )
      );
      await refreshData();
      showToast({ message: t("toastSaved"), variant: "success" });
      closeInstallment();
    } catch (err) {
      setError(errorMessage(err, t("saveFailed")));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!plan || !window.confirm(t("confirmDeletePlan"))) return;
    setSaving(true);
    try {
      const { error: delErr } = await supabase
        .from("installment_plans")
        .delete()
        .eq("id", plan.id);
      if (delErr) throw delErr;
      await refreshData();
      showToast({ message: t("toastDeleted"), variant: "info" });
      closeInstallment();
    } catch (err) {
      setError(errorMessage(err, t("deleteFailed")));
    } finally {
      setSaving(false);
    }
  };

  const segment = (active: boolean) =>
    `flex-1 px-2 py-1.5 text-xs font-medium whitespace-nowrap rounded-lg transition cursor-pointer ${
      active
        ? "bg-emerald-600 text-white"
        : "text-muted hover:text-foreground"
    }`;

  const figure = (
    key: SolveFor,
    label: string,
    value: string,
    onChange: (v: string) => void,
    solved: number | undefined
  ) => {
    const isSolved = !customRows && solveFor === key;
    const shown = isSolved ? text(solved) : value;
    return (
      <label className="block min-w-0">
        <span className={LABEL}>{label}</span>
        <input
          type="number"
          inputMode="decimal"
          step={key === "count" ? 1 : "any"}
          min="0"
          max={key === "count" ? MAX_INSTALLMENTS : undefined}
          value={shown}
          readOnly={isSolved}
          onChange={(e) => onChange(e.target.value)}
          className={`${INPUT} tabular-nums ${
            isSolved ? "border-dashed border-card-border bg-muted-bg" : border(shown)
          }`}
        />
      </label>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4 animate-backdrop-in"
      onClick={closeInstallment}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={plan ? t("editPlan") : t("addPlan")}
        className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-card border border-card-border p-5 sm:p-6 shadow-2xl animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">
            {plan ? t("editPlan") : t("addPlan")}
          </h2>
          <div className="flex items-center gap-1">
            {plan && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                title={t("delete")}
                aria-label={t("delete")}
                className="p-2 rounded-xl text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={closeInstallment}
              title={t("cancel")}
              aria-label={t("cancel")}
              className="p-2 rounded-xl text-muted hover:text-foreground hover:bg-muted-bg transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {byVoice && (
          <div className="mb-4 rounded-xl bg-muted-bg/80 border border-card-border px-3 py-2 text-xs">
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              {t("planVoiceBanner")}
            </p>
            <p className="mt-0.5">&ldquo;{draft.transcript}&rdquo;</p>
          </div>
        )}
        {draft.mismatch && (
          <div className="mb-4 rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
            {t("planVoiceMismatch")} {money(draft.per ?? 0, currency)}
          </div>
        )}

        <form onSubmit={handleSave} noValidate className="space-y-4">
          <label className="block">
            <span className={LABEL}>{t("planTitle")}</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("planTitlePlaceholder")}
              className={`${INPUT} ${border(title)}`}
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block min-w-0">
              <span className={LABEL}>{t("account")}</span>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={`${INPUT} ${border(accountId)}`}
              >
                <option value="">{t("selectAccountOption")}</option>
                {accountId && !account && (
                  <option value={accountId}>{t("archivedAccount")}</option>
                )}
                {accounts
                  .filter((a) => !hasLocked || a.currency === plan?.currency)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
              </select>
            </label>
            <label className="block min-w-0">
              <span className={LABEL}>{t("category")}</span>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={`${INPUT} ${border(categoryId)}`}
              >
                <option value="">{t("uncategorized")}</option>
                {categories
                  .filter((c) => c.type === "expense")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {!customRows && (
            <div>
              <span className={LABEL}>{t("planSolve")}</span>
              <div className="flex gap-1 p-1 bg-muted-bg rounded-xl">
                {(
                  [
                    ["per", t("planPer")],
                    ["principal", t("planPrincipal")],
                    ["count", t("planCount")],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={solveFor === key}
                    onClick={() => {
                      // Keep the figure shown so far in the field it came from
                      if (schedule && solveFor !== key) {
                        if (solveFor === "per") setPer(String(schedule.per));
                        if (solveFor === "count") setCount(String(schedule.count));
                        if (solveFor === "principal")
                          setPrincipal(String(schedule.principal));
                      }
                      setSolveFor(key);
                    }}
                    className={segment(solveFor === key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className={`grid gap-3 ${customRows ? "grid-cols-1" : "grid-cols-3"}`}>
            {figure(
              "principal",
              `${t("planPrincipal")} (${currency})`,
              principal,
              setPrincipal,
              schedule?.principal
            )}
            {!customRows &&
              figure("count", t("planCount"), count, setCount, schedule?.count)}
            {!customRows &&
              figure("per", t("planPer"), per, setPer, schedule?.per)}
          </div>
          {!customRows && !schedule && figuresGiven && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              {t("planCannotSolve")}
            </p>
          )}

          <div>
            <span className={LABEL}>{t("planInterest")}</span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-1 min-w-60 gap-1 p-1 bg-muted-bg rounded-xl">
                {(
                  [
                    ["none", t("interestNone")],
                    ["flat", t("interestFlat")],
                    ["effective", t("interestEffective")],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={interestType === key}
                    onClick={() => setInterestType(key)}
                    className={segment(interestType === key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {interestType !== "none" && (
                <label className="flex items-center gap-2 text-xs text-muted">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                    className={`${SMALL_INPUT} w-20 text-right tabular-nums ${border(rate)}`}
                  />
                  {interestType === "flat"
                    ? t("planRateFlat")
                    : t("planRateEffective")}
                </label>
              )}
            </div>
          </div>

          {!customRows && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block min-w-0">
                <span className={LABEL}>{t("planFirstDate")}</span>
                <input
                  type="date"
                  value={firstDate}
                  onChange={(e) => {
                    setFirstDate(e.target.value);
                    setAnchorDay(null);
                  }}
                  className={`${INPUT} ${border(firstDate)}`}
                />
              </label>
              <label className="block min-w-0">
                <span className={LABEL}>{t("planPaidCount")}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={paidCount}
                  onChange={(e) => setPaidCount(e.target.value)}
                  placeholder="0"
                  className={`${INPUT} tabular-nums ${
                    paidCount ? border(paidCount) : "border-card-border"
                  }`}
                />
              </label>
            </div>
          )}

          {rows.length > 0 && (
            <div className="rounded-xl border border-card-border bg-muted-bg/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold">
                  {t("planSchedule")} ({rows.length})
                </span>
                <div className="flex gap-1 p-0.5 bg-muted-bg rounded-lg">
                  <button
                    type="button"
                    aria-pressed={!pctMode}
                    onClick={() => showAs(false)}
                    className={segment(!pctMode)}
                  >
                    {t("planAsAmount")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={pctMode}
                    // Paid rows are fixed amounts, so the rest can't be shares of 100%
                    disabled={hasLocked}
                    onClick={() => showAs(true)}
                    className={`${segment(pctMode)} disabled:opacity-40`}
                  >
                    {t("planAsPercent")}
                  </button>
                </div>
              </div>
              {!customRows && (
                <p className="text-[11px] text-muted mb-2">{t("planEditHint")}</p>
              )}

              <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                {rows.map((row, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <span className="w-6 shrink-0 text-[11px] text-muted tabular-nums text-right">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        disabled={row.locked}
                        aria-label={`${t("amountOfRow")} ${i + 1}`}
                        value={row.pct ?? row.amount}
                        onChange={(e) =>
                          updateRow(
                            i,
                            row.pct !== null
                              ? { pct: e.target.value }
                              : { amount: e.target.value }
                          )
                        }
                        className={`${SMALL_INPUT} w-full text-right tabular-nums ${border(
                          row.pct ?? row.amount,
                          customRows !== null
                        )}`}
                      />
                      {row.pct !== null && (
                        <p className="text-[10px] text-muted text-right tabular-nums">
                          {money(amounts[i], currency)}
                        </p>
                      )}
                    </div>
                    <input
                      type="date"
                      disabled={row.locked}
                      aria-label={`${t("dateOfRow")} ${i + 1}`}
                      value={row.date}
                      onChange={(e) => updateRow(i, { date: e.target.value })}
                      className={`${SMALL_INPUT} w-32 ${border(
                        row.date,
                        customRows !== null
                      )}`}
                    />
                    <label className="flex items-center gap-1 text-[10px] text-muted shrink-0">
                      <input
                        type="checkbox"
                        disabled={row.locked}
                        checked={row.locked || row.paidBefore}
                        onChange={(e) =>
                          updateRow(i, { paidBefore: e.target.checked })
                        }
                        className="accent-emerald-600"
                      />
                      <span className="hidden min-[400px]:inline">
                        {t("planRowPaid")}
                      </span>
                    </label>
                    <button
                      type="button"
                      disabled={row.locked || rows.length === 1}
                      onClick={() => setRows(rows.filter((_, j) => j !== i))}
                      title={t("planRemoveRow")}
                      aria-label={`${t("planRemoveRow")} ${i + 1}`}
                      className="p-1 text-muted hover:text-rose-500 disabled:opacity-20 transition cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={addRow}
                  disabled={rows.length >= MAX_INSTALLMENTS}
                  className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  {t("planAddRow")}
                </button>
                {customRows && (
                  <button
                    type="button"
                    onClick={spreadEvenly}
                    className="inline-flex items-center gap-1 text-muted hover:text-foreground cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {t("planEven")}
                  </button>
                )}
              </div>

              <dl className="mt-2.5 pt-2.5 border-t border-card-border space-y-1 text-xs tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-muted">{t("planRowsTotal")}</dt>
                  <dd className="font-semibold">{money(total, currency)}</dd>
                </div>
                {interestType !== "none" && (
                  <div className="flex justify-between">
                    <dt className="text-muted">{t("planTotalInterest")}</dt>
                    <dd>{money(Math.max(0, round2(total - price)), currency)}</dd>
                  </div>
                )}
                {Math.abs(gap) > 0.005 && (
                  <div className="flex justify-between text-amber-600 dark:text-amber-400">
                    <dt>{gap > 0 ? t("planShort") : t("planOver")}</dt>
                    <dd>{money(Math.abs(gap), currency)}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3.5 py-2.5 text-xs text-rose-500"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white py-3 text-sm font-semibold transition shadow-sm cursor-pointer"
          >
            {saving ? t("saving") : t("save")}
          </button>
        </form>
      </div>
    </div>
  );
}
