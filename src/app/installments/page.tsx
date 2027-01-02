"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle2, Layers, Pencil, Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DueBadge, PayButton } from "@/components/DueItem";
import { useLanguage } from "@/context/LanguageContext";
import { useMoniq } from "@/context/MoniqContext";
import { useTodayIso } from "@/lib/browserState";
import { diffDays } from "@/lib/date";
import { isItemPaid, type PlanWithItems } from "@/lib/installment";

const unpaidOf = (plan: PlanWithItems) =>
  plan.items.filter((i) => !isItemPaid(i));
const sumOf = (items: { amount: number }[]) =>
  items.reduce((s, i) => s + Number(i.amount), 0);

export default function InstallmentsPage() {
  const {
    plans,
    installmentsReady,
    baseCurrency,
    getRate,
    money,
    openInstallment,
  } = useMoniq();
  const { t } = useLanguage();
  const todayIso = useTodayIso();
  const month = todayIso.slice(0, 7);

  const { active, done, remaining, dueByMonthEnd } = useMemo(() => {
    const active = plans.filter((p) => unpaidOf(p).length > 0);
    const totalOf = (pick: (p: PlanWithItems) => { amount: number }[]) =>
      active.reduce(
        (s, p) => s + sumOf(pick(p)) * getRate(p.currency, baseCurrency),
        0
      );
    return {
      active,
      done: plans.filter((p) => unpaidOf(p).length === 0),
      remaining: totalOf(unpaidOf),
      dueByMonthEnd: totalOf((p) =>
        unpaidOf(p).filter((i) => i.due_date.slice(0, 7) <= month)
      ),
    };
  }, [plans, baseCurrency, getRate, month]);

  return (
    <AppShell>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {t("navInstallments")}
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            {t("installmentsSubtitle")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/calendar"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-card border border-card-border text-xs font-medium text-muted hover:text-foreground transition"
          >
            <CalendarDays className="h-3.5 w-3.5" />
            {t("navCalendar")}
          </Link>
          <button
            type="button"
            onClick={() => openInstallment(null)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-3.5 py-2 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t("addPlan")}
          </button>
        </div>
      </div>

      {!installmentsReady ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
          {t("installmentsNotReady")}
        </div>
      ) : plans.length === 0 ? (
        <div className="rounded-2xl bg-card border border-card-border p-12 text-center">
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-3">
            <Layers className="h-6 w-6" />
          </div>
          <p className="text-sm text-muted">{t("noPlansYet")}</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
            {(
              [
                ["plansRemaining", remaining],
                ["plansThisMonth", dueByMonthEnd],
              ] as const
            ).map(([label, value]) => (
              <div
                key={label}
                className="rounded-2xl bg-card border border-card-border p-4"
              >
                <p className="text-xs text-muted mb-1">{t(label)}</p>
                <p className="text-2xl font-bold tabular-nums">
                  {money(value, baseCurrency)}
                </p>
              </div>
            ))}
          </div>

          {(
            [
              ["plansActive", active],
              ["plansDone", done],
            ] as const
          ).map(
            ([label, list]) =>
              list.length > 0 && (
                <section key={label} className="mb-6">
                  <h2 className="text-xs font-semibold text-muted mb-3">
                    {t(label)} ({list.length})
                  </h2>
                  <div className="space-y-3">
                    {list.map((plan) => (
                      <PlanCard key={plan.id} plan={plan} todayIso={todayIso} />
                    ))}
                  </div>
                </section>
              )
          )}
        </>
      )}
    </AppShell>
  );
}

function PlanCard({ plan, todayIso }: { plan: PlanWithItems; todayIso: string }) {
  const { accounts, money, openInstallment } = useMoniq();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  const unpaid = unpaidOf(plan);
  const paid = plan.items.length - unpaid.length;
  const next = unpaid[0];
  const account = accounts.find((a) => a.id === plan.account_id);
  const daysDiff = next && todayIso ? diffDays(todayIso, next.due_date) : 0;

  return (
    <div className="rounded-2xl bg-card border border-card-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold truncate">{plan.title}</h3>
          <p className="text-xs text-muted truncate">
            {account?.name ?? t("archivedAccount")} ·{" "}
            {money(sumOf(plan.items), plan.currency)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openInstallment(plan)}
          title={t("edit")}
          aria-label={`${t("edit")} ${plan.title}`}
          className="p-2 rounded-xl border border-card-border text-muted hover:text-foreground hover:bg-muted-bg transition cursor-pointer"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        role="progressbar"
        aria-label={plan.title}
        aria-valuemin={0}
        aria-valuemax={plan.items.length}
        aria-valuenow={paid}
        className="h-2 rounded-full bg-muted-bg overflow-hidden mt-3"
      >
        <div
          className="h-full rounded-full bg-emerald-500"
          style={{ width: `${(paid / Math.max(1, plan.items.length)) * 100}%` }}
        />
      </div>
      <div className="flex justify-between text-xs text-muted mt-1.5 tabular-nums">
        <span>
          {t("planPaidOf")} {paid}/{plan.items.length} {t("installmentUnit")}
        </span>
        <span>
          {t("planLeft")} {money(sumOf(unpaid), plan.currency)}
        </span>
      </div>

      {next && (
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-3 border-t border-card-border">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted">{t("planNext")}</span>
            <span className="tabular-nums">{next.due_date}</span>
            <span className="font-semibold tabular-nums">
              {money(next.amount, plan.currency)}
            </span>
            <DueBadge
              status={
                daysDiff < 0
                  ? "overdue"
                  : daysDiff === 0
                  ? "due_today"
                  : daysDiff <= 3
                  ? "due_soon"
                  : "upcoming"
              }
              daysDiff={daysDiff}
            />
          </div>
          {/* Keyed, so the busy state does not carry over to the next one */}
          <PayButton
            key={next.id}
            target={{ kind: "installment", plan, item: next }}
          />
        </div>
      )}

      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="mt-3 text-xs font-medium text-muted hover:text-foreground transition cursor-pointer"
      >
        {open ? t("planHideSchedule") : t("planShowSchedule")}
      </button>
      {open && (
        <ol className="mt-2 space-y-1 text-xs tabular-nums">
          {plan.items.map((item, i) => (
            <li key={item.id} className="flex items-center gap-3">
              <span className="w-6 text-right text-muted">{i + 1}</span>
              <span>{item.due_date}</span>
              <span className="ml-auto">{money(item.amount, plan.currency)}</span>
              <span className="w-4">
                {isItemPaid(item) && (
                  <CheckCircle2
                    aria-label={t("planRowPaid")}
                    className="h-4 w-4 text-emerald-500"
                  />
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
