"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  LayoutDashboard,
  LogOut,
  PieChart,
  Plus,
  Sparkles,
  Wallet,
} from "lucide-react";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { QuickAddModal } from "@/components/QuickAddModal";
import { OnboardingModal } from "@/components/OnboardingModal";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, profile, loading, signOut, openQuickAdd } = useMoniq();
  const { t } = useLanguage();

  const navItems = [
    { href: "/", label: t("navDashboard"), icon: LayoutDashboard, ready: true },
    {
      href: "/transactions",
      label: t("navTransactions"),
      icon: ArrowLeftRight,
      ready: true,
    },
    { href: "/accounts", label: t("navAccounts"), icon: Wallet, ready: true },
    { href: "/budgets", label: t("navBudgets"), icon: PieChart, ready: true },
    {
      href: "/analytics",
      label: t("navAnalytics"),
      icon: BarChart3,
      ready: true,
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
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-card-border bg-card">
        <div className="flex items-center gap-2.5 px-6 h-16 border-b border-card-border">
          <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="text-lg font-bold tracking-tight">Moniq</span>
          <div className="ml-auto flex items-center gap-1.5">
            <ThemeToggle />
            <LanguageToggle compact />
          </div>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => openQuickAdd(null)}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white font-medium py-2.5 px-4 text-sm transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t("addTransaction")}
            <kbd className="ml-auto hidden xl:inline-block text-[10px] bg-white/15 px-1.5 py-0.5 rounded">
              N
            </kbd>
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            if (!item.ready) {
              return (
                <div
                  key={item.href}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-muted/60 cursor-not-allowed select-none"
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-muted-bg text-muted">
                    {t("soon")}
                  </span>
                </div>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "text-muted hover:text-foreground hover:bg-muted-bg"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-card-border">
          <div className="flex items-center gap-3 mb-3 px-1">
            <div className="h-8 w-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xs font-bold uppercase">
              {(profile?.full_name || user.email || "U")[0]}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">
                {profile?.full_name || t("accountFallback")}
              </p>
              <p className="text-xs text-muted truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-muted hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t("signOut")}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between h-14 px-4 bg-card/85 backdrop-blur-md border-b border-card-border">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <span className="font-bold tracking-tight">Moniq</span>
          </div>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <LanguageToggle compact />
            <button
              type="button"
              onClick={signOut}
              title={t("signOut")}
              className="p-2 rounded-lg text-muted hover:text-rose-500 hover:bg-muted-bg transition cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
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
      <OnboardingModal />
    </div>
  );
}
