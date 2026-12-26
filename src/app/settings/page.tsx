"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Download,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Plus,
  Tag,
  Trash2,
  User,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { getSupabase } from "@/lib/supabase";
import { CURRENCIES } from "@/lib/currency";
import { getIconComponent } from "@/lib/icons";
import type { CategoryType } from "@/lib/types";

const CAT_COLORS = [
  "#10b981",
  "#f97316",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#ef4444",
  "#14b8a6",
  "#eab308",
];

export default function SettingsPage() {
  const { user, profile, categories, transactions, accounts, refreshData, signOut } =
    useMoniq();
  const { t } = useLanguage();
  const supabase = getSupabase();

  // Profile state
  const [fullName, setFullName] = useState("");
  const [baseCurrency, setBaseCurrency] = useState("THB");
  const [budgetStartDay, setBudgetStartDay] = useState("1");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  // Password state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);

  // Category state
  const [catName, setCatName] = useState("");
  const [catType, setCatType] = useState<CategoryType>("expense");
  const [catColor, setCatColor] = useState(CAT_COLORS[0]);
  const [savingCat, setSavingCat] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || "");
      setBaseCurrency(profile.base_currency || "THB");
      setBudgetStartDay(String(profile.budget_start_day || 1));
    }
  }, [profile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileErr(null);

    try {
      const startDay = Math.min(28, Math.max(1, Number(budgetStartDay) || 1));
      const { error } = await supabase.from("profiles").upsert({
        id: user.id,
        full_name: fullName.trim(),
        base_currency: baseCurrency,
        budget_start_day: startDay,
      });
      if (error) throw error;
      await refreshData();
      setProfileMsg(t("profileSaved"));
    } catch (err) {
      setProfileErr(
        (err as { message?: string })?.message || "Failed to update profile"
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdErr(null);

    if (newPassword.length < 6) {
      setPwdErr(t("passwordMinLength"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdErr(t("passwordMismatch"));
      return;
    }

    setSavingPwd(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      setPwdMsg(t("passwordUpdated"));
    } catch (err) {
      setPwdErr(
        (err as { message?: string })?.message || "Failed to update password"
      );
    } finally {
      setSavingPwd(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !catName.trim()) return;
    setSavingCat(true);
    try {
      const { error } = await supabase.from("categories").insert({
        user_id: user.id,
        name: catName.trim(),
        type: catType,
        icon: "tag",
        color: catColor,
      });
      if (!error) {
        setCatName("");
        await refreshData();
      }
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    await supabase.from("categories").delete().eq("id", id);
    await refreshData();
  };

  const handleExportCsv = () => {
    const accMap = new Map(accounts.map((a) => [a.id, a.name]));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));

    const header = [
      "Date",
      "Type",
      "Amount",
      "Currency",
      "ExchangeRate",
      "Account",
      "Category",
      "Payee",
      "Note",
      "Tags",
    ];
    const rows = transactions.map((tx) => [
      tx.date,
      tx.type,
      String(tx.amount),
      tx.currency,
      String(tx.exchange_rate || 1),
      accMap.get(tx.account_id) || "",
      tx.category_id ? catMap.get(tx.category_id) || "" : "",
      tx.payee || "",
      tx.note || "",
      (tx.tags || []).join(";"),
    ]);

    const csv = [header, ...rows]
      .map((r) =>
        r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `moniq-transactions-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          {t("navSettings")}
        </h1>
        <p className="text-xs sm:text-sm text-muted">
          {t("settingsSubtitle")}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Profile & Preferences */}
        <section className="rounded-2xl bg-card border border-card-border p-5 sm:p-6 animate-fade-up">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <User className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">{t("profileSection")}</h2>
              <p className="text-xs text-muted">{user?.email}</p>
            </div>
          </div>

          {profileErr && (
            <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 px-3.5 py-2.5 text-xs text-rose-500">
              {profileErr}
            </div>
          )}
          {profileMsg && (
            <div className="mb-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3.5 py-2.5 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" />
              {profileMsg}
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">
                {t("fullName")}
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t("fullNamePlaceholder")}
                className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  {t("baseCurrencyLabel")}
                </label>
                <select
                  value={baseCurrency}
                  onChange={(e) => setBaseCurrency(e.target.value)}
                  className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol}) — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  {t("budgetStartDayLabel")}
                </label>
                <input
                  type="number"
                  min="1"
                  max="28"
                  value={budgetStartDay}
                  onChange={(e) => setBudgetStartDay(e.target.value)}
                  className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium px-5 py-2.5 transition cursor-pointer"
            >
              {savingProfile ? t("saving") : t("saveChanges")}
            </button>
          </form>
        </section>

        {/* 2. Change Password */}
        <section
          className="rounded-2xl bg-card border border-card-border p-5 sm:p-6 animate-fade-up"
          style={{ animationDelay: "60ms" }}
        >
          <div className="flex items-center gap-2.5 mb-5">
            <div className="h-9 w-9 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
              <Lock className="h-4 w-4" />
            </div>
            <h2 className="text-sm font-semibold">{t("securitySection")}</h2>
          </div>

          {pwdErr && (
            <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 px-3.5 py-2.5 text-xs text-rose-500">
              {pwdErr}
            </div>
          )}
          {pwdMsg && (
            <div className="mb-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3.5 py-2.5 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" />
              {pwdMsg}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">
                {t("newPassword")}
              </label>
              <div className="relative">
                <input
                  type={showPwd ? "text" : "password"}
                  minLength={6}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-card-border bg-background px-3.5 pr-10 py-2.5 text-sm outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground cursor-pointer"
                >
                  {showPwd ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-muted mb-1">
                {t("confirmPassword")}
              </label>
              <input
                type={showPwd ? "text" : "password"}
                minLength={6}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <button
              type="submit"
              disabled={savingPwd}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium px-5 py-2.5 transition cursor-pointer"
            >
              {savingPwd ? t("saving") : t("updatePassword")}
            </button>
          </form>
        </section>

        {/* 3. Category Manager */}
        <section
          className="rounded-2xl bg-card border border-card-border p-5 sm:p-6 animate-fade-up"
          style={{ animationDelay: "100ms" }}
        >
          <div className="flex items-center gap-2.5 mb-5">
            <div className="h-9 w-9 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <Tag className="h-4 w-4" />
            </div>
            <h2 className="text-sm font-semibold">{t("categoriesSection")}</h2>
          </div>

          <form onSubmit={handleAddCategory} className="space-y-3 mb-5">
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder={t("categoryNamePlaceholder")}
                className="flex-1 rounded-xl border border-card-border bg-background px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
              />
              <select
                value={catType}
                onChange={(e) => setCatType(e.target.value as CategoryType)}
                className="rounded-xl border border-card-border bg-background px-3 py-2 text-xs font-medium outline-none"
              >
                <option value="expense">{t("expense")}</option>
                <option value="income">{t("income")}</option>
              </select>
              <button
                type="submit"
                disabled={savingCat}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium px-3 py-2 transition cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                {t("add")}
              </button>
            </div>
            <div className="flex items-center gap-2">
              {CAT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCatColor(c)}
                  className={`h-5 w-5 rounded-full transition cursor-pointer ${
                    catColor === c ? "ring-2 ring-offset-2 ring-emerald-500" : ""
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </form>

          <div className="max-h-60 overflow-y-auto divide-y divide-card-border">
            {categories.map((cat) => {
              const Icon = getIconComponent(cat.icon);
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-7 w-7 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: cat.color || "#64748b" }}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-sm font-medium truncate">
                      {cat.name}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted-bg text-muted">
                      {cat.type === "income" ? t("income") : t("expense")}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat.id)}
                    className="p-1.5 rounded-lg text-muted hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                    title={t("delete")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. Data Export & Sign Out */}
        <section
          className="rounded-2xl bg-card border border-card-border p-5 sm:p-6 flex flex-col justify-between animate-fade-up"
          style={{ animationDelay: "140ms" }}
        >
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              <div className="h-9 w-9 rounded-xl bg-teal-500/10 text-teal-500 flex items-center justify-center">
                <Download className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-semibold">{t("dataSection")}</h2>
            </div>
            <p className="text-xs text-muted mb-5 leading-relaxed">
              {t("exportCsvDesc")}
            </p>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-xl border border-card-border bg-background hover:bg-muted-bg text-sm font-medium px-4 py-2.5 transition cursor-pointer"
            >
              <Download className="h-4 w-4 text-emerald-500" />
              {t("exportCsvBtn")} ({transactions.length})
            </button>
          </div>

          <div className="pt-6 mt-6 border-t border-card-border">
            <button
              type="button"
              onClick={signOut}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-sm font-medium py-2.5 transition cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              {t("signOut")}
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
