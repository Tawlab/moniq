"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { User } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { fetchLiveRates, getApproxRate } from "@/lib/currency";
import { computeNextDueDate, getBillStatus, type BillStatus } from "@/lib/recurring";
import type {
  Account,
  AccountWithBalance,
  Budget,
  Category,
  Goal,
  Profile,
  RecurringBill,
  Transaction,
} from "@/lib/types";

export interface DueBillAlert {
  bill: RecurringBill;
  status: BillStatus;
  daysDiff: number;
}

interface MoniqContextValue {
  user: User | null;
  profile: Profile | null;
  accounts: AccountWithBalance[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  recurringBills: RecurringBill[];
  goals: Goal[];
  dueAlerts: DueBillAlert[];
  payRecurringBill: (bill: RecurringBill) => Promise<void>;
  netWorth: number;
  baseCurrency: string;
  privacyMode: boolean;
  togglePrivacyMode: () => void;
  loading: boolean;
  refreshData: () => Promise<void>;
  signOut: () => Promise<void>;
  quickAddOpen: boolean;
  editingTransaction: Transaction | null;
  openQuickAdd: (tx?: Transaction | null) => void;
  closeQuickAdd: () => void;
  lastAccountId: string | null;
  setLastAccountId: (id: string) => void;
}

const MoniqContext = createContext<MoniqContextValue | null>(null);

export function MoniqProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => getSupabase(), []);
  const router = useRouter();
  const pathname = usePathname();

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [rawAccounts, setRawAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [recurringBills, setRecurringBills] = useState<RecurringBill[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [todayIso, setTodayIso] = useState("");
  const [fxVersion, setFxVersion] = useState(0);
  const [privacyMode, setPrivacyMode] = useState(false);

  useEffect(() => {
    setTodayIso(new Date().toISOString().slice(0, 10));
    try {
      if (localStorage.getItem("moniq_privacy") === "1") {
        setPrivacyMode(true);
      }
    } catch {
      // ignore
    }
    fetchLiveRates().then((rates) => {
      if (rates) setFxVersion((v) => v + 1);
    });
  }, []);

  const togglePrivacyMode = useCallback(() => {
    setPrivacyMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("moniq_privacy", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] =
    useState<Transaction | null>(null);
  const [lastAccountId, setLastAccountIdState] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("moniq_last_account_id");
      if (saved) setLastAccountIdState(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  const setLastAccountId = useCallback((id: string) => {
    setLastAccountIdState(id);
    try {
      localStorage.setItem("moniq_last_account_id", id);
    } catch {
      // ignore
    }
  }, []);

  const fetchAll = useCallback(
    async (uid: string) => {
      setDataLoading(true);
      try {
        const [profRes, accRes, catRes, txRes, budRes, recRes, goalRes] =
          await Promise.all([
            supabase.from("profiles").select("*").eq("id", uid).maybeSingle(),
            supabase
              .from("accounts")
              .select("*")
              .eq("user_id", uid)
              .eq("is_archived", false)
              .order("created_at", { ascending: true }),
            supabase
              .from("categories")
              .select("*")
              .eq("user_id", uid)
              .order("name", { ascending: true }),
            supabase
              .from("transactions")
              .select("*")
              .eq("user_id", uid)
              .order("date", { ascending: false })
              .order("created_at", { ascending: false })
              .limit(1000),
            supabase
              .from("budgets")
              .select("*")
              .eq("user_id", uid)
              .order("created_at", { ascending: true }),
            supabase
              .from("recurring_bills")
              .select("*")
              .eq("user_id", uid)
              .order("next_due_date", { ascending: true }),
            supabase
              .from("goals")
              .select("*")
              .eq("user_id", uid)
              .order("created_at", { ascending: true }),
          ]);

        if (profRes.data) setProfile(profRes.data as Profile);
        if (accRes.data) setRawAccounts(accRes.data as Account[]);
        if (catRes.data) setCategories(catRes.data as Category[]);
        if (txRes.data) setTransactions(txRes.data as Transaction[]);
        if (budRes.data) setBudgets(budRes.data as Budget[]);
        if (recRes.data) setRecurringBills(recRes.data as RecurringBill[]);
        if (goalRes.data) setGoals(goalRes.data as Goal[]);
      } finally {
        setDataLoading(false);
      }
    },
    [supabase]
  );

  useEffect(() => {
    let active = true;
    let handlingCallback = false;

    const initAuth = async () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");
      const tokenHash = params.get("token_hash");
      const tokenType = params.get("type");
      const urlError =
        params.get("error_description") || params.get("error");

      if (urlError) {
        window.history.replaceState({}, "", window.location.pathname);
        if (active) {
          setUser(null);
          setAuthReady(true);
          router.replace(`/login?auth_error=${encodeURIComponent(urlError)}`);
        }
        return;
      }

      if (code || (tokenHash && tokenType)) {
        handlingCallback = true;
        let exchangeError: string | null = null;

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) exchangeError = error.message;
        } else if (tokenHash && tokenType) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: tokenType as "signup" | "email" | "recovery" | "magiclink",
          });
          if (error) exchangeError = error.message;
        }

        window.history.replaceState({}, "", window.location.pathname);
        handlingCallback = false;

        if (exchangeError) {
          const { data: fallback } = await supabase.auth.getUser();
          if (!fallback.user && active) {
            setUser(null);
            setAuthReady(true);
            router.replace(
              `/login?auth_error=${encodeURIComponent(
                "Confirmation link expired or opened on another device. Please sign in or enter the OTP code."
              )}`
            );
            return;
          }
        }
      }

      const { data } = await supabase.auth.getUser();
      if (!active) return;
      setUser(data.user ?? null);
      setAuthReady(true);
      if (data.user) {
        fetchAll(data.user.id);
      }
    };

    initAuth();

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (handlingCallback && event === "INITIAL_SESSION") return;
        const nextUser = session?.user ?? null;
        setUser(nextUser);
        setAuthReady(true);
        if (nextUser) {
          fetchAll(nextUser.id);
        } else {
          setProfile(null);
          setRawAccounts([]);
          setCategories([]);
          setTransactions([]);
          setBudgets([]);
          setRecurringBills([]);
          setGoals([]);
        }
      }
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [supabase, fetchAll, router]);

  useEffect(() => {
    if (!authReady) return;
    const isPublicAuthRoute =
      pathname === "/login" || pathname === "/reset-password";
    if (!user && !isPublicAuthRoute) {
      router.replace("/login");
    } else if (user && pathname === "/login") {
      router.replace("/");
    }
  }, [authReady, user, pathname, router]);

  // Global 'N' shortcut to open Quick Add on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!user || quickAddOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setEditingTransaction(null);
        setQuickAddOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user, quickAddOpen]);

  const baseCurrency = profile?.base_currency || "THB";

  const accounts = useMemo<AccountWithBalance[]>(() => {
    const deltaMap = new Map<string, number>();

    for (const tx of transactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") {
        deltaMap.set(tx.account_id, (deltaMap.get(tx.account_id) || 0) + amt);
      } else if (tx.type === "expense") {
        deltaMap.set(tx.account_id, (deltaMap.get(tx.account_id) || 0) - amt);
      } else if (tx.type === "transfer") {
        deltaMap.set(tx.account_id, (deltaMap.get(tx.account_id) || 0) - amt);
        if (tx.to_account_id) {
          const incoming = tx.to_amount != null ? Number(tx.to_amount) : amt;
          deltaMap.set(
            tx.to_account_id,
            (deltaMap.get(tx.to_account_id) || 0) + incoming
          );
        }
      }
    }

    return rawAccounts.map((acc) => {
      const current =
        (Number(acc.initial_balance) || 0) + (deltaMap.get(acc.id) || 0);
      const rate = getApproxRate(acc.currency, baseCurrency);
      return {
        ...acc,
        current_balance: current,
        base_balance: current * rate,
      };
    });
  }, [rawAccounts, transactions, baseCurrency, fxVersion]);

  const netWorth = useMemo(
    () => accounts.reduce((sum, acc) => sum + acc.base_balance, 0),
    [accounts]
  );

  const refreshData = useCallback(async () => {
    if (user) {
      await fetchAll(user.id);
    }
  }, [user, fetchAll]);

  const dueAlerts = useMemo<DueBillAlert[]>(() => {
    if (!todayIso) return [];
    const list: DueBillAlert[] = [];
    for (const bill of recurringBills) {
      if (!bill.is_active) continue;
      const { status, daysDiff } = getBillStatus(bill, todayIso);
      if (status !== "upcoming") {
        list.push({ bill, status, daysDiff });
      }
    }
    return list.sort((a, b) => a.daysDiff - b.daysDiff);
  }, [recurringBills, todayIso]);

  const payRecurringBill = useCallback(
    async (bill: RecurringBill) => {
      if (!user) return;
      const targetAccountId = bill.account_id || accounts[0]?.id;
      if (targetAccountId) {
        const rate = getApproxRate(bill.currency, baseCurrency);
        const { error: txErr } = await supabase.from("transactions").insert({
          user_id: user.id,
          account_id: targetAccountId,
          category_id: bill.category_id,
          type: bill.type,
          amount: Number(bill.amount),
          currency: bill.currency,
          exchange_rate: rate,
          date: new Date().toISOString().slice(0, 10),
          payee: bill.title,
          note: `Recurring: ${bill.title}`,
          tags: ["recurring"],
        });
        if (txErr) throw txErr;
      }

      const nextDate = computeNextDueDate(bill);
      const { error: updErr } = await supabase
        .from("recurring_bills")
        .update({ next_due_date: nextDate })
        .eq("id", bill.id);
      if (updErr) throw updErr;

      await fetchAll(user.id);
    },
    [user, accounts, baseCurrency, supabase, fetchAll]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  }, [supabase, router]);

  const openQuickAdd = useCallback((tx?: Transaction | null) => {
    setEditingTransaction(tx ?? null);
    setQuickAddOpen(true);
  }, []);

  const closeQuickAdd = useCallback(() => {
    setQuickAddOpen(false);
    setEditingTransaction(null);
  }, []);

  const value = useMemo<MoniqContextValue>(
    () => ({
      user,
      profile,
      accounts,
      categories,
      transactions,
      budgets,
      recurringBills,
      goals,
      dueAlerts,
      payRecurringBill,
      netWorth,
      baseCurrency,
      privacyMode,
      togglePrivacyMode,
      loading: !authReady || dataLoading,
      refreshData,
      signOut,
      quickAddOpen,
      editingTransaction,
      openQuickAdd,
      closeQuickAdd,
      lastAccountId,
      setLastAccountId,
    }),
    [
      user,
      profile,
      accounts,
      categories,
      transactions,
      budgets,
      recurringBills,
      goals,
      dueAlerts,
      payRecurringBill,
      netWorth,
      baseCurrency,
      privacyMode,
      togglePrivacyMode,
      authReady,
      dataLoading,
      refreshData,
      signOut,
      quickAddOpen,
      editingTransaction,
      openQuickAdd,
      closeQuickAdd,
      lastAccountId,
      setLastAccountId,
    ]
  );

  return (
    <MoniqContext.Provider value={value}>{children}</MoniqContext.Provider>
  );
}

export function useMoniq() {
  const ctx = useContext(MoniqContext);
  if (!ctx) throw new Error("useMoniq must be used inside MoniqProvider");
  return ctx;
}
