"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  CalendarClock,
  CalendarDays,
  Eye,
  EyeOff,
  LayoutDashboard,
  Layers,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  Settings,
  Sparkles,
  Target,
  Wallet,
} from "lucide-react";
import { useStoredValue, writeStored } from "@/lib/browserState";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NotificationBell } from "@/components/NotificationBell";
import { InstallmentModal } from "@/components/InstallmentModal";
import { QuickAddModal } from "@/components/QuickAddModal";
import { OnboardingModal } from "@/components/OnboardingModal";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    user,
    profile,
    dueAlerts,
    reminders,
    privacyMode,
    togglePrivacyMode,
    loading,
    signOut,
    openQuickAdd,
  } = useMoniq();
  const { t } = useLanguage();

  const collapsed = useStoredValue("moniq_sidebar_collapsed") === "1";
  const toggleSidebar = () =>
    writeStored("moniq_sidebar_collapsed", collapsed ? "0" : "1");

  const navItems = [
    { href: "/", label: t("navDashboard"), icon: LayoutDashboard, badge: 0 },
    {
      href: "/transactions",
      label: t("navTransactions"),
      icon: ArrowLeftRight,
      badge: 0,
    },
    {
      href: "/calendar",
      label: t("navCalendar"),
      icon: CalendarDays,
      badge: 0,
    },
    { href: "/accounts", label: t("navAccounts"), icon: Wallet, badge: 0 },
    { href: "/budgets", label: t("navBudgets"), icon: PieChart, badge: 0 },
    {
      href: "/recurring",
      label: t("navRecurring"),
      icon: CalendarClock,
      badge: dueAlerts.length,
    },
    {
      href: "/installments",
      label: t("navInstallments"),
      icon: Layers,
      badge: reminders.filter((r) => r.target.kind === "installment").length,
    },
    {
      href: "/goals",
      label: t("navGoals"),
      icon: Target,
      badge: 0,
    },
    {
      href: "/analytics",
      label: t("navAnalytics"),
      icon: BarChart3,
      badge: 0,
    },
    {
      href: "/settings",
      label: t("navSettings"),
      icon: Settings,
      badge: 0,
    },
  ];

  if (loading && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center animate-pulse">
            <Sparkles className="h-5 w-5" />
          </div>
          <p className="text-sm text-muted">{t("loading")}</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Sidebar (Collapsible) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 border-r border-card-border bg-card transition-all duration-300 z-30 ${
          collapsed ? "lg:w-[76px]" : "lg:w-64"
        }`}
      >
        {/* Brand + Collapse Button */}
        <div
          className={`flex items-center h-16 border-b border-card-border ${
            collapsed ? "justify-center px-2" : "justify-between px-4"
          }`}
        >
          <Link
            href="/"
            className="flex items-center gap-2.5 min-w-0"
            title="Moniq"
          >
            <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-sm shrink-0">
              <Sparkles className="h-4 w-4" />
            </div>
            {!collapsed && (
              <span className="text-lg font-bold tracking-tight truncate">
                Moniq
              </span>
            )}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title={t("collapseSidebar")}
              aria-label={t("collapseSidebar")}
              className="h-8 w-8 shrink-0 rounded-xl border border-card-border bg-background hover:bg-muted-bg text-muted hover:text-foreground flex items-center justify-center transition cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Quick Add + Expand Button (when collapsed) */}
        <div
          className={`px-3 pt-3 flex items-center ${
            collapsed ? "flex-col gap-2" : ""
          }`}
        >
          <button
            type="button"
            onClick={() => openQuickAdd(null)}
            title={t("addTransaction")}
            className={`flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white font-medium text-sm transition-all shadow-md shadow-emerald-600/20 cursor-pointer ${
              collapsed ? "h-10 w-10 p-0" : "w-full py-2.5 px-3.5"
            }`}
          >
            <Plus className="h-4 w-4 shrink-0" />
            {!collapsed && (
              <>
                <span className="truncate">{t("addTransaction")}</span>
                <kbd className="ml-auto hidden xl:inline-block text-[10px] bg-white/15 px-1.5 py-0.5 rounded">
                  N
                </kbd>
              </>
            )}
          </button>

          {collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title={t("expandSidebar")}
              aria-label={t("expandSidebar")}
              className="h-10 w-10 shrink-0 rounded-xl border border-card-border bg-background hover:bg-muted-bg text-muted hover:text-foreground flex items-center justify-center transition cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Utility Row (Bell, Theme, Language) — always fits cleanly inside sidebar */}
        <div
          className={`px-3 pt-3 pb-2 border-b border-card-border flex items-center ${
            collapsed ? "flex-col gap-2" : "justify-between gap-2"
          }`}
        >
          <div className={`flex items-center ${collapsed ? "flex-col gap-2" : "gap-1.5"}`}>
            <NotificationBell align="left" />
            <button
              type="button"
              onClick={togglePrivacyMode}
              title={privacyMode ? t("showBalances") : t("hideBalances")}
              aria-label={privacyMode ? t("showBalances") : t("hideBalances")}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border transition active:scale-90 cursor-pointer ${
                privacyMode
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
                  : "border-card-border bg-card hover:bg-muted-bg text-foreground"
              }`}
            >
              {privacyMode ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
            <ThemeToggle />
          </div>
          {!collapsed && <LanguageToggle compact />}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`relative flex items-center rounded-xl text-sm font-medium transition ${
                  collapsed
                    ? "justify-center h-10 w-10 mx-auto"
                    : "gap-3 px-3 py-2.5"
                } ${
                  active
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "text-muted hover:text-foreground hover:bg-muted-bg"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
                {item.badge > 0 && (
                  <span
                    className={`rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center ${
                      collapsed
                        ? "absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1"
                        : "ml-auto px-1.5 py-0.5"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User Profile & Sign Out */}
        <div className="p-3 border-t border-card-border">
          <Link
            href="/settings"
            title={t("navSettings")}
            className={`flex items-center rounded-xl hover:bg-muted-bg transition ${
              collapsed ? "justify-center p-1.5 mb-2" : "gap-3 p-2 mb-2"
            }`}
          >
            <div className="h-8 w-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xs font-bold uppercase shrink-0">
              {(profile?.full_name || user.email || "U")[0]}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">
                  {profile?.full_name || t("accountFallback")}
                </p>
                <p className="text-xs text-muted truncate">{user.email}</p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={signOut}
            title={t("signOut")}
            className={`w-full flex items-center rounded-xl text-xs font-medium text-muted hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer ${
              collapsed ? "justify-center py-2.5" : "gap-2 px-3 py-2"
            }`}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>{t("signOut")}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${
          collapsed ? "lg:pl-[76px]" : "lg:pl-64"
        }`}
      >
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between h-14 px-4 bg-card/85 backdrop-blur-md border-b border-card-border">
          <Link href="/" className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <span className="hidden min-[400px]:inline font-bold tracking-tight">
              Moniq
            </span>
          </Link>
          <div className="flex items-center gap-1.5">
            <Link
              href="/calendar"
              title={t("navCalendar")}
              aria-label={t("navCalendar")}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border transition ${
                pathname === "/calendar"
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
                  : "border-card-border bg-card text-foreground"
              }`}
            >
              <CalendarDays className="h-4 w-4" />
            </Link>
            <NotificationBell align="right" />
            <button
              type="button"
              onClick={togglePrivacyMode}
              title={privacyMode ? t("showBalances") : t("hideBalances")}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border transition cursor-pointer ${
                privacyMode
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
                  : "border-card-border bg-card text-foreground"
              }`}
            >
              {privacyMode ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
            <ThemeToggle />
            <LanguageToggle compact />
            <Link
              href="/settings"
              title={t("navSettings")}
              className={`p-2 rounded-lg transition ${
                pathname === "/settings"
                  ? "text-emerald-500 bg-emerald-500/10"
                  : "text-muted hover:text-foreground hover:bg-muted-bg"
              }`}
            >
              <Settings className="h-4 w-4" />
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav with Floating Center + FAB */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-card/95 backdrop-blur-md border-t border-card-border px-2">
        <div className="grid grid-cols-5 h-full items-center max-w-md mx-auto">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              pathname === "/" ? "text-emerald-500" : "text-muted"
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>{t("navHome")}</span>
          </Link>

          <Link
            href="/transactions"
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              pathname === "/transactions" ? "text-emerald-500" : "text-muted"
            }`}
          >
            <ArrowLeftRight className="h-5 w-5" />
            <span>{t("navHistory")}</span>
          </Link>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => openQuickAdd(null)}
              aria-label={t("addTransaction")}
              className="-mt-6 h-13 w-13 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/30 flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <Plus className="h-6 w-6" />
            </button>
          </div>

          <Link
            href="/accounts"
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              pathname === "/accounts" ? "text-emerald-500" : "text-muted"
            }`}
          >
            <Wallet className="h-5 w-5" />
            <span>{t("navAccounts")}</span>
          </Link>

          <Link
            href="/analytics"
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              pathname === "/analytics" ? "text-emerald-500" : "text-muted"
            }`}
          >
            <BarChart3 className="h-5 w-5" />
            <span>{t("navReports")}</span>
          </Link>
        </div>
      </nav>

      <QuickAddModal />
      <InstallmentModal />
      <OnboardingModal />
    </div>
  );
}
