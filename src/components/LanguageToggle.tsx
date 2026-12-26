"use client";

import { Languages } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { locale, toggleLocale } = useLanguage();

  return (
    <button
      type="button"
      onClick={toggleLocale}
      title={locale === "th" ? "Switch to English" : "เปลี่ยนเป็นภาษาไทย"}
      className={`inline-flex items-center gap-1.5 rounded-xl border border-card-border bg-card hover:bg-muted-bg text-xs font-semibold transition cursor-pointer ${
        compact ? "px-2.5 py-1.5" : "px-3 py-1.5"
      }`}
    >
      <Languages className="h-3.5 w-3.5 text-emerald-500" />
      <span className={locale === "th" ? "text-foreground" : "text-muted"}>
        TH
      </span>
      <span className="text-muted/50">/</span>
      <span className={locale === "en" ? "text-foreground" : "text-muted"}>
        EN
      </span>
    </button>
  );
}
