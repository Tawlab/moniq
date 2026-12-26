"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCircle2, ChevronRight } from "lucide-react";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney } from "@/lib/currency";

export function NotificationBell({ align = "right" }: { align?: "left" | "right" }) {
  const { dueAlerts, payRecurringBill } = useMoniq();
  const { t } = useLanguage();

  const [open, setOpen] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const count = dueAlerts.length;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={t("notifications")}
        aria-label={t("notifications")}
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-xl border border-card-border bg-card hover:bg-muted-bg text-foreground transition active:scale-90 cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {count > 0 && (
          <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm animate-pulse">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute mt-2 w-80 max-w-[90vw] rounded-2xl bg-card border border-card-border shadow-2xl z-50 overflow-hidden animate-modal-in ${
            align === "left" ? "left-0" : "right-0"
          }`}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-card-border bg-muted-bg/50">
            <span className="text-xs font-semibold">{t("notifications")}</span>
            <Link
              href="/recurring"
              onClick={() => setOpen(false)}
              className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5"
            >
              {t("manageRecurring")}
              <ChevronRight className="h-3 w-3" />
            </Link>
          </div>

          {count === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-muted">
              {t("noNotifications")}
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-card-border">
              {dueAlerts.map(({ bill, status, daysDiff }) => {
                const badgeText =
                  status === "overdue"
                    ? `${t("overdueDays")} ${Math.abs(daysDiff)} ${t("daysUnit")}`
                    : status === "due_today"
                    ? t("dueToday")
                    : `${t("dueInDays")} ${daysDiff} ${t("daysUnit")}`;

                return (
                  <div
                    key={bill.id}
                    className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-muted-bg/40 transition"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">
                        {bill.title}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            status === "overdue" || status === "due_today"
                              ? "bg-rose-500/15 text-rose-500"
                              : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {badgeText}
                        </span>
                        <span className="text-[11px] text-muted tabular-nums">
                          {formatMoney(bill.amount, bill.currency)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={payingId === bill.id}
                      onClick={async () => {
                        setPayingId(bill.id);
                        try {
                          await payRecurringBill(bill);
                        } finally {
                          setPayingId(null);
                        }
                      }}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-medium px-2.5 py-1.5 transition cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {bill.type === "income"
                        ? t("markReceived")
                        : t("markPaid")}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
