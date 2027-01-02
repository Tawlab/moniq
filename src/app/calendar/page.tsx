"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Layers } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PayButton } from "@/components/DueItem";
import { useLanguage } from "@/context/LanguageContext";
import { useMoniq } from "@/context/MoniqContext";
import { useTodayIso } from "@/lib/browserState";
import {
  buildMonthEvents,
  sumEvents,
  type CalendarEvent,
  type EventKind,
} from "@/lib/calendar";
import { parseIsoDate, toIsoDate } from "@/lib/date";
import type { TranslationKey } from "@/lib/i18n";

const STYLE: Record<EventKind, { dot: string; chip: string }> = {
  expense: { dot: "bg-rose-500", chip: "bg-rose-500/10 text-rose-600 dark:text-rose-400" },
  income: { dot: "bg-emerald-500", chip: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  transfer: { dot: "bg-indigo-500", chip: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400" },
  bill: { dot: "bg-amber-500", chip: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  installment: { dot: "bg-violet-500", chip: "bg-violet-500/15 text-violet-700 dark:text-violet-400" },
  cutoff: { dot: "bg-slate-400", chip: "bg-slate-500/15 text-slate-600 dark:text-slate-300" },
  cardDue: { dot: "bg-sky-500", chip: "bg-sky-500/15 text-sky-700 dark:text-sky-400" },
};

const KIND_LABEL: Record<EventKind, TranslationKey> = {
  expense: "expense",
  income: "income",
  transfer: "transfer",
  bill: "navRecurring",
  installment: "navInstallments",
  cutoff: "calCutoff",
  cardDue: "calCardDue",
};

const FILTERS: { key: string; label: TranslationKey; kinds: EventKind[] }[] = [
  { key: "records", label: "calFilterRecords", kinds: ["expense", "income", "transfer"] },
  { key: "bills", label: "calFilterBills", kinds: ["bill"] },
  { key: "installments", label: "calFilterInstallments", kinds: ["installment"] },
  { key: "cards", label: "calFilterCards", kinds: ["cardDue", "cutoff"] },
];

const MAX_CHIPS = 3;

export default function CalendarPage() {
  const {
    transactions,
    recurringBills,
    plans,
    accounts,
    categories,
    baseCurrency,
    getRate,
    toBase,
    money,
    openQuickAdd,
  } = useMoniq();
  const { locale, t } = useLanguage();
  const todayIso = useTodayIso();

  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);

  const selected = chosenDate ?? todayIso;
  const month = selected.slice(0, 7);

  const events = useMemo(() => {
    if (!month) return [];
    return buildMonthEvents(
      { transactions, bills: recurringBills, plans, accounts, todayIso },
      Number(month.slice(0, 4)),
      Number(month.slice(5)) - 1
    );
  }, [month, transactions, recurringBills, plans, accounts, todayIso]);

  const totals = useMemo(
    () => sumEvents(events, toBase, baseCurrency, getRate),
    [events, toBase, baseCurrency, getRate]
  );

  const byDate = useMemo(() => {
    const hiddenKinds = new Set(
      FILTERS.filter((f) => hidden.includes(f.key)).flatMap((f) => f.kinds)
    );
    const map = new Map<string, CalendarEvent[]>();
    // What still needs attention comes before what is already done
    const sorted = [...events].sort(
      (a, b) => Number(!a.target) - Number(!b.target)
    );
    for (const e of sorted) {
      if (hiddenKinds.has(e.kind)) continue;
      const list = map.get(e.date);
      if (list) list.push(e);
      else map.set(e.date, [e]);
    }
    return map;
  }, [events, hidden]);

  const categoryNames = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );
  const titleOf = (e: CalendarEvent) =>
    e.title ||
    categoryNames.get(e.transaction?.category_id ?? "") ||
    t(KIND_LABEL[e.kind]);

  const dateLocale = locale === "th" ? "th-TH" : "en-US";
  const first = month ? parseIsoDate(`${month}-01`) : null;

  const shiftMonth = (delta: number) => {
    if (!first) return;
    const next = new Date(first.getFullYear(), first.getMonth() + delta, 1);
    const iso = toIsoDate(next);
    setChosenDate(iso.slice(0, 7) === todayIso.slice(0, 7) ? todayIso : iso);
  };

  const cells: (string | null)[] = [];
  if (first) {
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    cells.push(...Array<null>(first.getDay()).fill(null));
    for (let d = 1; d <= days; d++) {
      cells.push(`${month}-${String(d).padStart(2, "0")}`);
    }
  }
  // 2023-01-01 was a Sunday
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2023, 0, 1 + i).toLocaleDateString(dateLocale, { weekday: "short" })
  );

  const selectedEvents = byDate.get(selected) ?? [];
  const showsCards = selectedEvents.some(
    (e) => e.kind === "cardDue" || e.kind === "cutoff"
  );

  const statusOf = (e: CalendarEvent) => {
    if (e.transaction || e.status === "info") return null;
    if (e.status === "overdue") {
      return { label: t("overdue"), cls: "bg-rose-500/15 text-rose-500" };
    }
    if (e.status === "done") {
      return {
        label: t("calPaidStatus"),
        cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
      };
    }
    if (e.status === "estimate") {
      return { label: t("calEstimate"), cls: "bg-muted-bg text-muted" };
    }
    return {
      label: e.direction === "in" ? t("calExpected") : t("calDue"),
      cls: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    };
  };

  const navButton =
    "p-2 rounded-xl border border-card-border hover:bg-muted-bg transition cursor-pointer";

  return (
    <AppShell>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {t("navCalendar")}
          </h1>
          <p className="text-xs sm:text-sm text-muted">{t("calendarSubtitle")}</p>
        </div>
        <Link
          href="/installments"
          className="self-start inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-card border border-card-border text-xs font-medium text-muted hover:text-foreground transition"
        >
          <Layers className="h-3.5 w-3.5" />
          {t("navInstallments")}
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {(
          [
            ["calPaid", totals.paid, "text-rose-500"],
            ["calToPay", totals.toPay, "text-amber-600 dark:text-amber-400"],
            ["calReceived", totals.received, "text-emerald-600 dark:text-emerald-400"],
            ["calToReceive", totals.toReceive, "text-foreground"],
          ] as const
        ).map(([label, value, cls]) => (
          <div
            key={label}
            className="rounded-2xl bg-card border border-card-border p-3.5 min-w-0"
          >
            <p className="text-xs text-muted mb-0.5">{t(label)}</p>
            <p className={`text-base sm:text-xl font-bold tabular-nums truncate ${cls}`}>
              {money(value, baseCurrency)}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {FILTERS.map((f) => {
          const on = !hidden.includes(f.key);
          return (
            <button
              key={f.key}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setHidden(
                  on ? [...hidden, f.key] : hidden.filter((k) => k !== f.key)
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                on
                  ? "border-card-border bg-card text-foreground"
                  : "border-dashed border-card-border text-muted line-through opacity-60"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${STYLE[f.kinds[0]].dot}`} />
              {t(f.label)}
            </button>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-[1fr_20rem] gap-4 items-start">
        <div className="rounded-2xl bg-card border border-card-border p-3 sm:p-4 min-w-0">
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label={t("calPrevMonth")}
              className={navButton}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold">
                {first?.toLocaleDateString(dateLocale, {
                  month: "long",
                  year: "numeric",
                })}
              </h2>
              {selected !== todayIso && (
                <button
                  type="button"
                  onClick={() => setChosenDate(null)}
                  className="rounded-lg border border-card-border px-2 py-1 text-[11px] font-medium text-muted hover:text-foreground transition cursor-pointer"
                >
                  {t("calToday")}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label={t("calNextMonth")}
              className={navButton}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-muted mb-1">
            {weekdays.map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((iso, i) => {
              if (!iso) return <div key={`empty-${i}`} />;
              const list = byDate.get(iso) ?? [];
              const overdue = list.some((e) => e.status === "overdue");
              return (
                <button
                  key={iso}
                  type="button"
                  data-date={iso}
                  aria-pressed={iso === selected}
                  aria-label={`${parseIsoDate(iso).toLocaleDateString(dateLocale, {
                    day: "numeric",
                    month: "long",
                  })} (${list.length})`}
                  onClick={() => setChosenDate(iso)}
                  className={`min-w-0 min-h-12 sm:min-h-24 flex flex-col items-stretch rounded-xl border p-1 sm:p-1.5 text-left transition cursor-pointer ${
                    iso === selected
                      ? "border-emerald-500 ring-1 ring-emerald-500"
                      : overdue
                      ? "border-rose-500/50"
                      : "border-card-border hover:bg-muted-bg"
                  }`}
                >
                  <span
                    className={`self-center sm:self-start text-[11px] font-semibold h-5 min-w-5 px-1 rounded-full inline-flex items-center justify-center ${
                      iso === todayIso
                        ? "bg-emerald-600 text-white"
                        : "text-muted"
                    }`}
                  >
                    {Number(iso.slice(8))}
                  </span>

                  {/* Phones: one dot per kind */}
                  <span className="sm:hidden flex flex-wrap justify-center gap-0.5 mt-1">
                    {[...new Set(list.map((e) => e.kind))].map((kind) => (
                      <span
                        key={kind}
                        className={`h-1.5 w-1.5 rounded-full ${STYLE[kind].dot}`}
                      />
                    ))}
                  </span>

                  <span className="hidden sm:flex flex-col gap-0.5 mt-1 min-w-0">
                    {list.slice(0, MAX_CHIPS).map((e) => (
                      <span
                        key={e.key}
                        className={`truncate rounded px-1 py-0.5 text-[10px] font-medium ${STYLE[e.kind].chip}`}
                      >
                        {e.kind === "cutoff" ? `${t("calCutoff")} ` : ""}
                        {titleOf(e)}
                      </span>
                    ))}
                    {list.length > MAX_CHIPS && (
                      <span className="text-[10px] text-muted px-1">
                        +{list.length - MAX_CHIPS}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <section
          aria-live="polite"
          className="rounded-2xl bg-card border border-card-border p-4 min-w-0"
        >
          <h2 className="text-sm font-semibold mb-3">
            {selected &&
              parseIsoDate(selected).toLocaleDateString(dateLocale, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
          </h2>
          {selectedEvents.length === 0 ? (
            <p className="text-xs text-muted py-4 text-center">{t("calNothing")}</p>
          ) : (
            <ul className="divide-y divide-card-border">
              {selectedEvents.map((e) => {
                const status = statusOf(e);
                const heading = (
                  <>
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${STYLE[e.kind].dot}`}
                      />
                      <span className="text-sm font-medium truncate">
                        {titleOf(e)}
                      </span>
                    </span>
                    <span className="block text-[11px] text-muted truncate pl-4">
                      {t(KIND_LABEL[e.kind])}
                      {e.detail ? ` · ${e.detail}` : ""}
                    </span>
                  </>
                );
                return (
                  <li key={e.key} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      {e.transaction ? (
                        <button
                          type="button"
                          onClick={() => openQuickAdd(e.transaction)}
                          className="min-w-0 text-left hover:underline cursor-pointer"
                        >
                          {heading}
                        </button>
                      ) : (
                        <div className="min-w-0">{heading}</div>
                      )}
                      {e.amount !== null && (
                        <span
                          className={`shrink-0 text-sm font-semibold tabular-nums ${
                            e.direction === "in"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : ""
                          }`}
                        >
                          {money(e.amount, e.currency)}
                        </span>
                      )}
                    </div>
                    {(status || e.target) && (
                      <div className="flex items-center justify-between gap-2 mt-1.5 pl-4">
                        {status ? (
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${status.cls}`}
                          >
                            {status.label}
                          </span>
                        ) : (
                          <span />
                        )}
                        {e.target && <PayButton target={e.target} />}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {showsCards && (
            <p className="text-[11px] text-muted mt-3 pt-3 border-t border-card-border">
              {t("calCardNote")}
            </p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
