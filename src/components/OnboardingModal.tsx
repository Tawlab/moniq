"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { CURRENCIES } from "@/lib/currency";
import type { AccountType } from "@/lib/types";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { ArrowRight, Check, Sparkles, Wallet } from "lucide-react";

export function OnboardingModal() {
  const { user, profile, accounts, loading, refreshData } = useMoniq();
  const { t } = useLanguage();
  const supabase = getSupabase();

  const [step, setStep] = useState<1 | 2>(1);
  const [baseCurrency, setBaseCurrency] = useState(
    profile?.base_currency || "THB"
  );
  const [accountName, setAccountName] = useState("Main Bank");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("bank");
  const [initialBalance, setInitialBalance] = useState("0");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (!user) return;
    try {
      const done = localStorage.getItem(`moniq_onboarded_${user.id}`);
      setDismissed(done === "1");
    } catch {
      setDismissed(false);
    }
  }, [user]);

  useEffect(() => {
    if (profile?.base_currency) {
      setBaseCurrency(profile.base_currency);
    }
  }, [profile?.base_currency]);

  const markDone = () => {
    setDismissed(true);
    if (user) {
      try {
        localStorage.setItem(`moniq_onboarded_${user.id}`, "1");
      } catch {
        // ignore
      }
    }
  };

  if (loading || !user || accounts.length > 0 || dismissed) return null;

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { error: profErr } = await supabase
        .from("profiles")
        .upsert({ id: user.id, base_currency: baseCurrency });
      if (profErr) throw profErr;

      const { error: accErr } = await supabase.from("accounts").insert({
        user_id: user.id,
        name: accountName.trim() || "Main Account",
        account_number: accountNumber.trim() || null,
        type: accountType,
        currency: baseCurrency,
        initial_balance: Number(initialBalance) || 0,
        color: "#10b981",
      });
      if (accErr) throw accErr;

      markDone();
      await refreshData();
    } catch (err) {
      const msg =
        (err as { message?: string })?.message ||
        "Failed to save account setup.";
      const code = (err as { code?: string })?.code;
      setError(code ? `${msg} (${code})` : msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-backdrop-in">
      <div className="w-full max-w-md rounded-2xl bg-card border border-card-border p-6 shadow-2xl animate-modal-in">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              {step === 1 ? (
                <Sparkles className="h-5 w-5" />
              ) : (
                <Wallet className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold">
                {step === 1 ? t("welcomeMoniq") : t("createFirstAccount")}
              </h2>
              <p className="text-xs text-muted">
                {t("stepOf")} {step} {t("of")} 2
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={markDone}
            className="text-xs text-muted hover:text-foreground cursor-pointer"
          >
            {t("skip")}
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 px-3.5 py-2.5 text-xs text-rose-500">
            {error}
          </div>
        )}

        {step === 1 ? (
          <div className="space-y-4">
            <p className="text-sm text-muted">{t("chooseCurrencyDesc")}</p>
            <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
              {CURRENCIES.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setBaseCurrency(c.code)}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                    baseCurrency === c.code
                      ? "border-emerald-500 bg-emerald-500/10 text-foreground"
                      : "border-card-border hover:bg-muted-bg"
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">
                      {c.symbol} {c.code}
                    </div>
                    <div className="text-[11px] text-muted">{c.name}</div>
                  </div>
                  {baseCurrency === c.code && (
                    <Check className="h-4 w-4 text-emerald-500" />
                  )}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium py-2.5 text-sm transition cursor-pointer"
            >
              {t("continue")} <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <form onSubmit={handleComplete} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted mb-1.5">
                {t("accountName")}
              </label>
              <input
                type="text"
                required
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder={t("accountNamePlaceholder")}
                className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted mb-1.5">
                {t("accountNumber")}
              </label>
              <input
                type="text"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder={t("accountNumberPlaceholder")}
                className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm font-mono tabular-nums outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-muted mb-1.5">
                  {t("accountType")}
                </label>
                <select
                  value={accountType}
                  onChange={(e) =>
                    setAccountType(e.target.value as AccountType)
                  }
                  className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="bank">{t("typeBank")}</option>
                  <option value="cash">{t("typeCash")}</option>
                  <option value="credit">{t("typeCredit")}</option>
                  <option value="investment">{t("typeInvestment")}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1.5">
                  {t("currentBalance")} ({baseCurrency})
                </label>
                <input
                  type="number"
                  step="any"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex-1 rounded-xl border border-card-border py-2.5 text-sm font-medium hover:bg-muted-bg transition cursor-pointer"
              >
                {t("back")}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-[2] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium py-2.5 text-sm transition cursor-pointer"
              >
                {saving ? t("creating") : t("startTracking")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
