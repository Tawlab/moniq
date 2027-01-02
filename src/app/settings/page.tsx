"use client";

import { useState } from "react";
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
import { useToast } from "@/context/ToastContext";
import { getSupabase } from "@/lib/supabase";
import { CURRENCIES } from "@/lib/currency";
import { getTodayIso } from "@/lib/date";
import { errorMessage } from "@/lib/errors";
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

const CAT_ICONS = [
  "tag",
  "utensils",
  "coffee",
  "car",
  "home",
  "shopping-bag",
  "heart",
  "briefcase",
  "trending-up",
  "plane",
  "gamepad",
  "graduation",
  "gift",
  "sparkles",
];

type SettingsTab = "profile" | "categories" | "security" | "data";

export default function SettingsPage() {
  const {
    user,
    profile,
    categories,
    transactions,
    budgets,
    accounts,
    refreshData,
    signOut,
  } = useMoniq();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const supabase = getSupabase();

  const [tab, setTab] = useState<SettingsTab>("profile");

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
  const [catIcon, setCatIcon] = useState("tag");
  const [savingCat, setSavingCat] = useState(false);

  // Fill the form when the saved profile loads or changes.
  const [filledFrom, setFilledFrom] = useState<typeof profile>(null);
  if (profile && profile !== filledFrom) {
    setFilledFrom(profile);
    setFullName(profile.full_name || "");
    setBaseCurrency(profile.base_currency || "THB");
    setBudgetStartDay(String(profile.budget_start_day || 1));
  }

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
        icon: catIcon,
        color: catColor,
      });
      if (error) throw error;
      setCatName("");
      await refreshData();
    } catch (err) {
      showToast({
        message: errorMessage(err, t("saveFailed")),
        variant: "error",
      });
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    // Deleting a category also deletes its budgets (foreign key cascade).
    const budgetCount = budgets.filter((b) => b.category_id === id).length;
    const warning = budgetCount
      ? `\n\n${t("confirmDeleteCategoryBudgets")} ${budgetCount}`
      : "";
    if (!window.confirm(t("confirmDeleteCategory") + warning)) return;

    const { error } = await supabase.from("categories").delete().eq("id", id);
    if (error) {
      showToast({
        message: errorMessage(error, t("deleteFailed")),
        variant: "error",
      });
      return;
    }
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
      "ToAccount",
      "ToAmount",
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
      tx.to_account_id ? accMap.get(tx.to_account_id) || "" : "",
      tx.to_amount != null ? String(tx.to_amount) : "",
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
    link.download = `moniq-transactions-${getTodayIso()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const tabs: { key: SettingsTab; label: string; icon: typeof User }[] = [
    { key: "profile", label: t("profileSection"), icon: User },
    { key: "categories", label: t("categoriesSection"), icon: Tag },
    { key: "security", label: t("securitySection"), icon: Lock },
    { key: "data", label: t("dataSection"), icon: Download },
  ];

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

      {/* Clean Tab Bar */}
      <div className="flex flex-wrap gap-2 mb-6 animate-fade-up">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-medium transition cursor-pointer ${
                active
                  ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/20"
                  : "bg-card border border-card-border text-muted hover:text-foreground hover:bg-muted-bg"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="max-w-2xl animate-fade-up" key={tab}>
        {tab === "profile" && (
          <section className="rounded-2xl bg-card border border-card-border p-5 sm:p-6">
            <div className="flex items-center gap-3 mb-5 pb-4 border-b border-card-border">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center text-lg font-bold uppercase shadow-sm">
                {(fullName || user?.email || "U")[0]}
              </div>
              <div>
                <h2 className="text-base font-semibold">
                  {fullName || t("accountFallback")}
                </h2>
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
                className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white text-sm font-medium px-5 py-2.5 transition cursor-pointer"
              >
                {savingProfile ? t("saving") : t("saveChanges")}
              </button>
            </form>
          </section>
        )}

        {tab === "categories" && (
          <section className="rounded-2xl bg-card border border-card-border p-5 sm:p-6">
            <form onSubmit={handleAddCategory} className="space-y-3.5 mb-6">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder={t("categoryNamePlaceholder")}
                  className="flex-1 rounded-xl border border-card-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                />
                <div className="flex gap-2">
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
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium px-4 py-2 transition cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    {t("add")}
                  </button>
                </div>
              </div>

              {/* Icon Picker */}
              <div className="flex flex-wrap items-center gap-1.5">
                {CAT_ICONS.map((ic) => {
                  const Icon = getIconComponent(ic);
                  const selected = catIcon === ic;
                  return (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setCatIcon(ic)}
                      className={`h-8 w-8 rounded-lg flex items-center justify-center border transition cursor-pointer ${
                        selected
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-500"
                          : "border-card-border bg-background text-muted hover:text-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>

              {/* Color Picker */}
              <div className="flex items-center gap-2">
                {CAT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCatColor(c)}
                    className={`h-6 w-6 rounded-full transition cursor-pointer ${
                      catColor === c
                        ? "ring-2 ring-offset-2 ring-emerald-500"
                        : ""
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </form>

            <div className="divide-y divide-card-border">
              {categories.map((cat) => {
                const Icon = getIconComponent(cat.icon);
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-8 w-8 rounded-xl flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: cat.color || "#64748b" }}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="text-sm font-medium truncate">
                        {cat.name}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted-bg text-muted">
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
        )}

        {tab === "security" && (
          <section className="rounded-2xl bg-card border border-card-border p-5 sm:p-6">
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
        )}

        {tab === "data" && (
          <section className="rounded-2xl bg-card border border-card-border p-5 sm:p-6 space-y-6">
            <div>
              <h2 className="text-sm font-semibold mb-2">{t("dataSection")}</h2>
              <p className="text-xs text-muted mb-4 leading-relaxed">
                {t("exportCsvDesc")}
              </p>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-4 py-2.5 transition cursor-pointer"
              >
                <Download className="h-4 w-4" />
                {t("exportCsvBtn")} ({transactions.length})
              </button>
            </div>

            <div className="pt-5 border-t border-card-border">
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
        )}
      </div>
    </AppShell>
  );
}
