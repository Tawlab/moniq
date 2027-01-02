"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useMoniq } from "@/context/MoniqContext";
import type { PayTarget } from "@/lib/calendar";
import type { BillStatus } from "@/lib/recurring";

export function DueBadge({
  status,
  daysDiff,
}: {
  status: BillStatus;
  daysDiff: number;
}) {
  const { t } = useLanguage();
  const urgent = status === "overdue" || status === "due_today";
  return (
    <span
      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${
        urgent
          ? "bg-rose-500/15 text-rose-500"
          : status === "due_soon"
          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
          : "bg-muted-bg text-muted"
      }`}
    >
      {status === "overdue"
        ? `${t("overdueDays")} ${Math.abs(daysDiff)} ${t("daysUnit")}`
        : status === "due_today"
        ? t("dueToday")
        : `${t("dueInDays")} ${daysDiff} ${t("daysUnit")}`}
    </span>
  );
}

export function PayButton({
  target,
  onPay,
}: {
  target: PayTarget;
  onPay?: () => void;
}) {
  const { accounts, pay } = useMoniq();
  const { t } = useLanguage();
  const [paying, setPaying] = useState(false);

  const onCard =
    target.kind === "installment" &&
    accounts.find((a) => a.id === target.plan.account_id)?.type === "credit";
  const label =
    target.kind === "card"
      ? t("payCard")
      : onCard
      ? t("recordCharge")
      : target.kind === "bill" && target.bill.type === "income"
      ? t("markReceived")
      : t("markPaid");

  return (
    <button
      type="button"
      disabled={paying}
      onClick={async () => {
        onPay?.();
        setPaying(true);
        try {
          await pay(target);
        } finally {
          setPaying(false);
        }
      }}
      className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-medium px-2.5 py-1.5 transition cursor-pointer"
    >
      <CheckCircle2 className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}
