"use client";

import { useMemo, useState } from "react";
import { Archive, Pencil, Plus, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { getSupabase } from "@/lib/supabase";
import { CURRENCIES, formatMoney, getCurrencyInfo } from "@/lib/currency";
import { getAccountTypeIcon } from "@/lib/icons";
import type { AccountType, AccountWithBalance } from "@/lib/types";

const ACCOUNT_COLORS = [
  "#10b981",
  "#3b82f6",
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#f97316",
  "#0f172a",
  "#14b8a6",
];

const BANK_PRESETS: {
  label: string;
  type: AccountType;
  color: string;
}[] = [
  { label: "กสิกรไทย (KBank)", type: "bank", color: "#10b981" },
  { label: "ไทยพาณิชย์ (SCB)", type: "bank", color: "#8b5cf6" },
  { label: "กรุงไทย (KTB)", type: "bank", color: "#3b82f6" },
  { label: "กรุงเทพ (BBL)", type: "bank", color: "#1d4ed8" },
  { label: "กรุงศรี (BAY)", type: "bank", color: "#eab308" },
  { label: "เงินสด (Cash)", type: "cash", color: "#14b8a6" },
  { label: "บัตรเครดิต", type: "credit", color: "#0f172a" },
];

export default function AccountsPage() {
  const { user, accounts, netWorth, baseCurrency, privacyMode, refreshData } =
    useMoniq();
  const { t } = useLanguage();
  const supabase = getSupabase();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AccountWithBalance | null>(null);
  const [name, setName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [type, setType] = useState<AccountType>("bank");
  const [currency, setCurrency] = useState(baseCurrency);
  const [initialBalance, setInitialBalance] = useState("0");
  const [creditLimit, setCreditLimit] = useState("");
  const [billingDay, setBillingDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [annualFee, setAnnualFee] = useState("");
  const [color, setColor] = useState(ACCOUNT_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const typeLabel = (accType: AccountType) => {
    switch (accType) {
      case "cash":
        return t("typeCash");
      case "bank":
        return t("typeBank");
      case "credit":
        return t("typeCredit");
      case "investment":
        return t("typeInvestment");
      case "asset":
        return t("typeAsset");
      case "liability":
        return t("typeLiability");
    }
  };

  const grouped = useMemo(() => {
    const groups: {
      title: string;
      types: AccountType[];
      items: AccountWithBalance[];
    }[] = [
      { title: t("groupCashBank"), types: ["cash", "bank"], items: [] },
      { title: t("groupCredit"), types: ["credit"], items: [] },
      {
        title: t("groupInvestAsset"),
        types: ["investment", "asset"],
        items: [],
      },
      { title: t("groupLiability"), types: ["liability"], items: [] },
    ];
    for (const acc of accounts) {
      const target = groups.find((g) => g.types.includes(acc.type));
      if (target) target.items.push(acc);
    }
    return groups.filter((g) => g.items.length > 0);
  }, [accounts, t]);

  const totals = useMemo(() => {
    let assets = 0;
    let liabilities = 0;
    for (const acc of accounts) {
      if (acc.base_balance >= 0) assets += acc.base_balance;
      else liabilities += Math.abs(acc.base_balance);
    }
    return { assets, liabilities };
  }, [accounts]);

  const openNew = () => {
    setEditing(null);
    setName("");
    setAccountNumber("");
    setType("bank");
    setCurrency(baseCurrency);
    setInitialBalance("0");
    setCreditLimit("");
    setBillingDay("");
    setDueDay("");
    setAnnualFee("");
    setColor(ACCOUNT_COLORS[0]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (acc: AccountWithBalance) => {
    setEditing(acc);
    setName(acc.name);
    setAccountNumber(acc.account_number || "");
    setType(acc.type);
    setCurrency(acc.currency);
    setInitialBalance(String(acc.initial_balance));
    setCreditLimit(acc.credit_limit != null ? String(acc.credit_limit) : "");
    setBillingDay(acc.billing_day != null ? String(acc.billing_day) : "");
    setDueDay(acc.due_day != null ? String(acc.due_day) : "");
    setAnnualFee(acc.annual_fee != null ? String(acc.annual_fee) : "");
    setColor(acc.color || ACCOUNT_COLORS[0]);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      const clampDay = (val: string) => {
        const n = Number(val);
        return val && Number.isFinite(n) && n >= 1 && n <= 31 ? Math.round(n) : null;
      };
      const payload = {
        user_id: user.id,
        name: name.trim(),
        account_number: accountNumber.trim() || null,
        type,
        currency,
        initial_balance: Number(initialBalance) || 0,
        credit_limit:
          type === "credit" && creditLimit ? Number(creditLimit) : null,
        billing_day: type === "credit" ? clampDay(billingDay) : null,
        due_day: type === "credit" ? clampDay(dueDay) : null,
        annual_fee:
          type === "credit" && annualFee !== "" ? Number(annualFee) : null,
        color,
      };
      if (editing) {
        const { error } = await supabase
          .from("accounts")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("accounts").insert(payload);
        if (error) throw error;
      }
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      const msg =
        (err as { message?: string; details?: string; code?: string })
          ?.message || "Failed to save account";
      const code = (err as { code?: string })?.code;
      setFormError(code ? `${msg} (${code})` : msg);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (id: string) => {
    setSaving(true);
    setFormError(null);
    try {
      const { error } = await supabase
        .from("accounts")
        .update({ is_archived: true })
        .eq("id", id);
      if (error) throw error;
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      const msg =
        (err as { message?: string })?.message || "Failed to archive account";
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
            {t("navAccounts")}
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            {t("accountsSubtitle")}
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-3.5 py-2.5 transition shadow-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>{t("addAccount")}</span>
        </button>
      </div>

      {/* Net Worth Summary Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-6 animate-fade-up">
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5">
          <p className="text-xs font-medium text-muted mb-1">
            {t("totalNetWorth")}
          </p>
          <p className="text-2xl font-bold tabular-nums">
            {formatMoney(netWorth, baseCurrency, { masked: privacyMode })}
          </p>
        </div>
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5">
          <p className="text-xs font-medium text-muted mb-1">
            {t("totalAssets")}
          </p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatMoney(totals.assets, baseCurrency, { masked: privacyMode })}
          </p>
        </div>
        <div className="rounded-2xl bg-card border border-card-border p-4 sm:p-5">
          <p className="text-xs font-medium text-muted mb-1">
            {t("totalLiabilities")}
          </p>
          <p className="text-2xl font-bold tabular-nums text-rose-500">
            {formatMoney(totals.liabilities, baseCurrency, {
              masked: privacyMode,
            })}
          </p>
        </div>
      </div>

      {/* Grouped Accounts */}
      {grouped.length === 0 ? (
        <div className="rounded-2xl bg-card border border-card-border p-12 text-center">
          <p className="text-sm text-muted mb-4">{t("noAccountsAdded")}</p>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-4 py-2.5 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" /> {t("createYourFirstAccount")}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map((group) => (
            <section key={group.title}>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted mb-3">
                {group.title}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {group.items.map((acc) => {
                  const Icon = getAccountTypeIcon(acc.type);
                  const usedCredit =
                    acc.type === "credit" && acc.credit_limit
                      ? Math.max(0, -acc.current_balance)
                      : 0;
                  const creditPct =
                    acc.credit_limit && acc.credit_limit > 0
                      ? Math.min(100, (usedCredit / acc.credit_limit) * 100)
                      : 0;

                  return (
                    <div
                      key={acc.id}
                      onClick={() => openEdit(acc)}
                      className="group relative overflow-hidden rounded-2xl bg-card border border-card-border hover:border-emerald-500/40 p-4 sm:p-5 card-interactive cursor-pointer"
                    >
                      <div
                        className="absolute inset-x-0 top-0 h-1"
                        style={{ backgroundColor: acc.color || "#10b981" }}
                      />
                      <div className="flex items-start justify-between mb-4">
                        <div className="flex items-center gap-3">
                          <div
                            className="h-10 w-10 rounded-xl flex items-center justify-center text-white shadow-sm"
                            style={{ backgroundColor: acc.color || "#0f172a" }}
                          >
                            <Icon className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold">
                              {acc.name}
                            </h3>
                            <p className="text-xs text-muted">
                              {typeLabel(acc.type)} · {acc.currency}
                            </p>
                            {acc.account_number && (
                              <p className="text-[11px] text-muted font-mono tabular-nums mt-0.5">
                                {acc.account_number}
                              </p>
                            )}
                          </div>
                        </div>
                        <Pencil className="h-3.5 w-3.5 text-muted opacity-0 group-hover:opacity-100 transition" />
                      </div>

                      <p
                        className={`text-xl font-bold tabular-nums ${
                          acc.current_balance < 0
                            ? "text-rose-500"
                            : "text-foreground"
                        }`}
                      >
                        {formatMoney(acc.current_balance, acc.currency, {
                          masked: privacyMode,
                        })}
                      </p>
                      {acc.currency !== baseCurrency && (
                        <p className="text-xs text-muted tabular-nums mt-0.5">
                          ≈ {formatMoney(acc.base_balance, baseCurrency, {
                            masked: privacyMode,
                          })}
                        </p>
                      )}

                      {acc.type === "credit" &&
                        (acc.credit_limit ||
                          acc.billing_day ||
                          acc.due_day ||
                          acc.annual_fee != null) && (
                          <div className="mt-3 pt-3 border-t border-card-border space-y-2">
                            {acc.credit_limit && (
                              <div>
                                <div className="flex justify-between text-[11px] text-muted mb-1">
                                  <span>{t("creditUsed")}</span>
                                  <span className="tabular-nums">
                                    {Math.round(creditPct)}% {t("creditOf")}{" "}
                                    {formatMoney(acc.credit_limit, acc.currency, {
                                      masked: privacyMode,
                                    })}
                                  </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-muted-bg overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      creditPct > 80
                                        ? "bg-rose-500"
                                        : creditPct > 50
                                        ? "bg-amber-500"
                                        : "bg-emerald-500"
                                    }`}
                                    style={{ width: `${creditPct}%` }}
                                  />
                                </div>
                              </div>
                            )}
                            {(acc.billing_day ||
                              acc.due_day ||
                              acc.annual_fee != null) && (
                              <div className="flex flex-wrap gap-1.5 text-[10px] text-muted">
                                {acc.billing_day && (
                                  <span className="px-2 py-0.5 rounded-md bg-muted-bg tabular-nums">
                                    {t("billingShort")} {acc.billing_day}
                                  </span>
                                )}
                                {acc.due_day && (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 tabular-nums font-medium">
                                    {t("dueShort")} {acc.due_day}
                                  </span>
                                )}
                                {acc.annual_fee != null && (
                                  <span className="px-2 py-0.5 rounded-md bg-muted-bg tabular-nums">
                                    {t("feeShort")}{" "}
                                    {formatMoney(acc.annual_fee, acc.currency)}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Add / Edit Account Modal */}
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
                {editing ? t("editAccount") : t("newAccount")}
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

            <form onSubmit={handleSave} className="space-y-3.5">
              {/* 1-Tap Bank / Wallet Presets */}
              {!editing && (
                <div className="flex flex-wrap gap-1.5">
                  {BANK_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setName(p.label);
                        setType(p.type);
                        setColor(p.color);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition cursor-pointer ${
                        name === p.label
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "border-card-border bg-muted-bg/50 text-muted hover:text-foreground"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: p.color }}
                      />
                      {p.label}
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  {t("accountName")}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("accountNamePlaceholder")}
                  className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              {/* Big Initial Balance Input */}
              <div className="rounded-xl bg-muted-bg/60 border border-card-border px-3.5 py-2.5 flex items-center gap-2">
                <span className="text-xl font-bold text-muted">
                  {getCurrencyInfo(currency).symbol}
                </span>
                <input
                  type="number"
                  step="any"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  placeholder="0.00"
                  aria-label={t("initialBalance")}
                  className="w-full bg-transparent text-2xl font-bold tabular-nums outline-none placeholder:text-muted/40"
                />
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  aria-label={t("currency")}
                  className="text-xs font-semibold text-foreground px-2 py-1 rounded-lg bg-card border border-card-border outline-none"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("accountType")}
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as AccountType)}
                    className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  >
                    <option value="bank">{t("typeBank")}</option>
                    <option value="cash">{t("typeCash")}</option>
                    <option value="credit">{t("typeCredit")}</option>
                    <option value="investment">{t("typeInvestment")}</option>
                    <option value="asset">{t("typeAsset")}</option>
                    <option value="liability">{t("typeLiability")}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("accountNumber")}
                  </label>
                  <input
                    type="text"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder={t("accountNumberPlaceholder")}
                    className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm font-mono tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {type === "credit" && (
                <div className="rounded-xl border border-card-border bg-muted-bg/40 p-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-muted mb-1">
                        {t("creditLimit")}
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={creditLimit}
                        onChange={(e) => setCreditLimit(e.target.value)}
                        placeholder={t("optional")}
                        className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-xs sm:text-sm tabular-nums outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-muted mb-1">
                        {t("annualFee")}
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={annualFee}
                        onChange={(e) => setAnnualFee(e.target.value)}
                        placeholder="0"
                        className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-xs sm:text-sm tabular-nums outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-muted mb-1">
                        {t("billingDay")}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={billingDay}
                        onChange={(e) => setBillingDay(e.target.value)}
                        placeholder="1–31"
                        className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-xs sm:text-sm tabular-nums outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-muted mb-1">
                        {t("dueDay")}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={dueDay}
                        onChange={(e) => setDueDay(e.target.value)}
                        placeholder="1–31"
                        className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-xs sm:text-sm tabular-nums outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-muted mb-2">
                  {t("accentColor")}
                </label>
                <div className="flex items-center gap-2">
                  {ACCOUNT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`h-7 w-7 rounded-full transition cursor-pointer ${
                        color === c ? "ring-2 ring-offset-2 ring-emerald-500" : ""
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                {editing && (
                  <button
                    type="button"
                    onClick={() => handleArchive(editing.id)}
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 px-3.5 py-2.5 text-sm font-medium transition cursor-pointer"
                  >
                    <Archive className="h-4 w-4" />
                    {t("archive")}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium py-2.5 text-sm transition cursor-pointer"
                >
                  {saving
                    ? t("saving")
                    : editing
                    ? t("saveChanges")
                    : t("createAccountBtn")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
