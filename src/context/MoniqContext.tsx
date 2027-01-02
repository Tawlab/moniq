"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { User } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import {
  fetchLiveRates,
  formatMoney,
  getApproxRate,
  type LiveRates,
} from "@/lib/currency";
import { useStoredValue, useTodayIso, writeStored } from "@/lib/browserState";
import { getTodayIso } from "@/lib/date";
import {
  buildReminders,
  type PayTarget,
  type Reminder,
} from "@/lib/calendar";
import {
  fetchAllRows,
  isMissingTable,
  payBill,
  payInstallmentItem,
} from "@/lib/db";
import { errorMessage } from "@/lib/errors";
import {
  buildInstallmentPayment,
  joinPlans,
  round2,
  type PlanWithItems,
} from "@/lib/installment";
import {
  computeBalances,
  groupSplits,
  toBaseAmount,
  type GetRate,
  type SplitsByTx,
} from "@/lib/ledger";
import {
  buildBillPayment,
  computeNextDueDate,
  getBillStatus,
  type BillStatus,
} from "@/lib/recurring";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";
import type {
  Account,
  AccountWithBalance,
  Budget,
  Category,
  Goal,
  InstallmentItem,
  InstallmentPlan,
  Profile,
  RecurringBill,
  Transaction,
  TransactionSplit,
} from "@/lib/types";
import type { InstallmentDraft } from "@/lib/voiceInstallment";

export interface DueBillAlert {
  bill: RecurringBill;
  status: BillStatus;
  daysDiff: number;
}

/** Starting values for a new transaction. */
export type QuickAddPrefill = Partial<
  Pick<
    Transaction,
    "type" | "amount" | "account_id" | "to_account_id" | "to_amount"
  >
>;

/** What the instalment form is open for: an existing plan or a new one. */
export interface InstallmentFormState {
  plan: PlanWithItems | null;
  draft: Partial<InstallmentDraft>;
}

interface MoniqContextValue {
  user: User | null;
  profile: Profile | null;
  accounts: AccountWithBalance[];
  categories: Category[];
  transactions: Transaction[];
  splitsByTx: SplitsByTx;
  budgets: Budget[];
  recurringBills: RecurringBill[];
  goals: Goal[];
  dueAlerts: DueBillAlert[];
  plans: PlanWithItems[];
  /** False until the instalments migration has been run. */
  installmentsReady: boolean;
  /** Bills, instalments and cards that are overdue or due soon. */
  reminders: Reminder[];
  /** Reports failures itself, in a toast. */
  payRecurringBill: (bill: RecurringBill) => Promise<void>;
  /** Pays a bill or instalment, or opens a prefilled transfer for a card. */
  pay: (target: PayTarget) => Promise<void>;
  installmentForm: InstallmentFormState | null;
  openInstallment: (
    plan: PlanWithItems | null,
    draft?: Partial<InstallmentDraft>
  ) => void;
  closeInstallment: () => void;
  /** Exchange rate using live rates when they are loaded. */
  getRate: GetRate;
  /** A transaction's amount in the current base currency. */
  toBase: (tx: Transaction) => number;
  /** formatMoney that hides amounts while privacy mode is on. */
  money: typeof formatMoney;
  netWorth: number;
  baseCurrency: string;
  privacyMode: boolean;
  togglePrivacyMode: () => void;
  loading: boolean;
  refreshData: () => Promise<void>;
  signOut: () => Promise<void>;
  quickAddOpen: boolean;
  editingTransaction: Transaction | null;
  quickAddPrefill: QuickAddPrefill | null;
  openQuickAdd: (
    tx?: Transaction | null,
    prefill?: QuickAddPrefill | null
  ) => void;
  closeQuickAdd: () => void;
  lastAccountId: string | null;
  setLastAccountId: (id: string) => void;
}

interface UserData {
  profile: Profile | null;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  splits: TransactionSplit[];
  budgets: Budget[];
  recurringBills: RecurringBill[];
  goals: Goal[];
  /** Null when the tables do not exist yet. */
  installmentPlans: InstallmentPlan[] | null;
  installmentItems: InstallmentItem[] | null;
}

const EMPTY_DATA: UserData = {
  profile: null,
  accounts: [],
  categories: [],
  transactions: [],
  splits: [],
  budgets: [],
  recurringBills: [],
  goals: [],
  installmentPlans: [],
  installmentItems: [],
};

const nullIfMissing = async <T,>(rows: Promise<T[]>): Promise<T[] | null> => {
  try {
    return await rows;
  } catch (err) {
    if (isMissingTable(err)) return null;
    throw err;
  }
};

const MoniqContext = createContext<MoniqContextValue | null>(null);

export function MoniqProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => getSupabase(), []);
  const router = useRouter();
  const pathname = usePathname();

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const { t } = useLanguage();
  const { showToast } = useToast();

  const [data, setData] = useState<UserData>(EMPTY_DATA);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [liveRates, setLiveRates] = useState<LiveRates | null>(null);
  const { profile, categories, transactions, budgets, recurringBills, goals } =
    data;

  const todayIso = useTodayIso();
  const privacyMode = useStoredValue("moniq_privacy") === "1";
  const lastAccountId = useStoredValue("moniq_last_account_id");

  useEffect(() => {
    fetchLiveRates().then(setLiveRates);
  }, []);

  const togglePrivacyMode = useCallback(() => {
    writeStored("moniq_privacy", privacyMode ? "0" : "1");
  }, [privacyMode]);

  const setLastAccountId = useCallback((id: string) => {
    writeStored("moniq_last_account_id", id);
  }, []);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] =
    useState<Transaction | null>(null);
  const [quickAddPrefill, setQuickAddPrefill] =
    useState<QuickAddPrefill | null>(null);
  const [installmentForm, setInstallmentForm] =
    useState<InstallmentFormState | null>(null);

  const currentUserId = useRef<string | null>(null);
  const latestFetch = useRef(0);

  const applyUser = useCallback((next: User | null) => {
    const nextId = next?.id ?? null;
    if (nextId !== currentUserId.current) {
      currentUserId.current = nextId;
      setData(EMPTY_DATA);
      setLoadedUserId(null);
    }
    setUser(next);
    setAuthReady(true);
  }, []);

  /** Loads everything, or changes nothing and throws if any part fails. */
  const fetchAll = useCallback(
    async (uid: string) => {
      const fetchId = ++latestFetch.current;
      const owned = <T,>(table: string, orderBy: string, ascending = true) =>
        fetchAllRows<T>((from, to) =>
          supabase
            .from(table)
            .select("*", { count: "exact" })
            .eq("user_id", uid)
            .order(orderBy, { ascending })
            .order("created_at", { ascending })
            .order("id")
            .range(from, to)
        );

      const [
        profileRes,
        accounts,
        categories,
        transactions,
        splits,
        budgets,
        recurringBills,
        goals,
        installmentPlans,
        installmentItems,
      ] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", uid).maybeSingle(),
        owned<Account>("accounts", "created_at"),
        owned<Category>("categories", "name"),
        owned<Transaction>("transactions", "date", false),
        // No user_id column: RLS limits this to the user's own transactions.
        fetchAllRows<TransactionSplit>((from, to) =>
          supabase
            .from("transaction_splits")
            .select("*", { count: "exact" })
            .order("id")
            .range(from, to)
        ),
        owned<Budget>("budgets", "created_at"),
        owned<RecurringBill>("recurring_bills", "next_due_date"),
        owned<Goal>("goals", "created_at"),
        nullIfMissing(owned<InstallmentPlan>("installment_plans", "created_at")),
        nullIfMissing(
          // No user_id column: limited by RLS, like the splits.
          fetchAllRows<InstallmentItem>((from, to) =>
            supabase
              .from("installment_items")
              .select("*", { count: "exact" })
              .order("id")
              .range(from, to)
          )
        ),
      ]);
      if (profileRes.error) throw profileRes.error;

      // Ignore results overtaken by a newer load or a change of user.
      if (fetchId !== latestFetch.current || uid !== currentUserId.current) {
        return;
      }
      setData({
        profile: profileRes.data as Profile | null,
        accounts: accounts.filter((a) => !a.is_archived),
        categories,
        transactions,
        splits,
        budgets,
        recurringBills,
        goals,
        installmentPlans,
        installmentItems,
      });
      setLoadedUserId(uid);
    },
    [supabase]
  );

  const userId = user?.id ?? null;

  const refreshData = useCallback(async () => {
    if (!userId) return;
    const load = async (): Promise<void> => {
      try {
        await fetchAll(userId);
      } catch (err) {
        console.error("Loading data failed", err);
        showToast({
          message: t("loadFailed"),
          variant: "error",
          undoLabel: t("retry"),
          onUndo: load,
        });
      }
    };
    await load();
  }, [userId, fetchAll, showToast, t]);

  // Load once per signed-in user. Auth events such as a token refresh or the
  // tab regaining focus must not reload, so this depends on the id only.
  const refreshRef = useRef(refreshData);
  useEffect(() => {
    refreshRef.current = refreshData;
  }, [refreshData]);
  useEffect(() => {
    if (userId) void refreshRef.current();
  }, [userId]);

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
          applyUser(null);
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
            applyUser(null);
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
      applyUser(data.user ?? null);
    };

    initAuth();

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (handlingCallback && event === "INITIAL_SESSION") return;
        applyUser(session?.user ?? null);
      }
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [supabase, applyUser, router]);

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
      if (!user || quickAddOpen || installmentForm) return;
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
        setQuickAddPrefill(null);
        setQuickAddOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user, quickAddOpen, installmentForm]);

  const baseCurrency = profile?.base_currency || "THB";

  const getRate = useCallback<GetRate>(
    (from, to) => getApproxRate(from, to, liveRates),
    [liveRates]
  );

  const toBase = useCallback(
    (tx: Transaction) => toBaseAmount(tx, baseCurrency, getRate),
    [baseCurrency, getRate]
  );

  const money = useCallback<typeof formatMoney>(
    (amount, currency, options) =>
      formatMoney(amount, currency, { masked: privacyMode, ...options }),
    [privacyMode]
  );

  const splitsByTx = useMemo(() => groupSplits(data.splits), [data.splits]);

  const accounts = useMemo<AccountWithBalance[]>(
    () => computeBalances(data.accounts, transactions, baseCurrency, getRate),
    [data.accounts, transactions, baseCurrency, getRate]
  );

  const netWorth = useMemo(
    () => accounts.reduce((sum, acc) => sum + acc.base_balance, 0),
    [accounts]
  );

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

  const installmentsReady =
    data.installmentPlans !== null && data.installmentItems !== null;
  const plans = useMemo(
    () => joinPlans(data.installmentPlans ?? [], data.installmentItems ?? []),
    [data.installmentPlans, data.installmentItems]
  );

  const reminders = useMemo(
    () =>
      buildReminders({
        transactions,
        bills: recurringBills,
        plans,
        accounts,
        todayIso,
      }),
    [transactions, recurringBills, plans, accounts, todayIso]
  );

  const payRecurringBill = useCallback(
    async (bill: RecurringBill) => {
      if (!userId) return;
      const account = bill.account_id
        ? accounts.find((a) => a.id === bill.account_id)
        : accounts[0];
      if (!account) {
        showToast({ message: t("billAccountMissing"), variant: "error" });
        return;
      }
      try {
        await payBill(
          supabase,
          userId,
          bill,
          computeNextDueDate(bill),
          buildBillPayment(bill, account, baseCurrency, getRate, getTodayIso())
        );
      } catch (err) {
        showToast({
          message: errorMessage(err, t("saveFailed")),
          variant: "error",
        });
      }
      await refreshData();
    },
    [userId, accounts, baseCurrency, getRate, supabase, refreshData, showToast, t]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  }, [supabase, router]);

  const openQuickAdd = useCallback(
    (tx?: Transaction | null, prefill?: QuickAddPrefill | null) => {
      setEditingTransaction(tx ?? null);
      setQuickAddPrefill(prefill ?? null);
      setQuickAddOpen(true);
    },
    []
  );

  const openInstallment = useCallback(
    (plan: PlanWithItems | null, draft: Partial<InstallmentDraft> = {}) => {
      if (!installmentsReady) {
        showToast({ message: t("installmentsNotReady"), variant: "error" });
        return;
      }
      setQuickAddOpen(false);
      setInstallmentForm({ plan, draft });
    },
    [installmentsReady, showToast, t]
  );
  const closeInstallment = useCallback(() => setInstallmentForm(null), []);

  const pay = useCallback(
    async (target: PayTarget) => {
      if (target.kind === "bill") return payRecurringBill(target.bill);

      if (target.kind === "card") {
        const { account: card, amount } = target;
        const sources = accounts.filter((a) => a.type !== "credit");
        const sameCurrency = sources.filter((a) => a.currency === card.currency);
        const source =
          sameCurrency.find((a) => a.id === lastAccountId) ??
          sameCurrency[0] ??
          sources[0];
        openQuickAdd(null, {
          type: "transfer",
          account_id: source?.id,
          to_account_id: card.id,
          amount: source
            ? round2(amount * getRate(card.currency, source.currency))
            : amount,
          to_amount: amount,
        });
        return;
      }

      const { plan, item } = target;
      const account = accounts.find((a) => a.id === plan.account_id);
      if (!account) {
        showToast({ message: t("planAccountMissing"), variant: "error" });
        return;
      }
      try {
        await payInstallmentItem(
          supabase,
          item.id,
          buildInstallmentPayment(
            plan,
            item,
            account,
            baseCurrency,
            getRate,
            getTodayIso()
          )
        );
      } catch (err) {
        showToast({
          message: errorMessage(err, t("saveFailed")),
          variant: "error",
        });
      }
      await refreshData();
    },
    [
      payRecurringBill,
      accounts,
      lastAccountId,
      openQuickAdd,
      baseCurrency,
      getRate,
      supabase,
      refreshData,
      showToast,
      t,
    ]
  );

  const closeQuickAdd = useCallback(() => {
    setQuickAddOpen(false);
    setEditingTransaction(null);
    setQuickAddPrefill(null);
  }, []);

  const value = useMemo<MoniqContextValue>(
    () => ({
      user,
      profile,
      accounts,
      categories,
      transactions,
      splitsByTx,
      budgets,
      recurringBills,
      goals,
      dueAlerts,
      plans,
      installmentsReady,
      reminders,
      payRecurringBill,
      pay,
      installmentForm,
      openInstallment,
      closeInstallment,
      quickAddPrefill,
      getRate,
      toBase,
      money,
      netWorth,
      baseCurrency,
      privacyMode,
      togglePrivacyMode,
      loading: !authReady || (userId !== null && loadedUserId !== userId),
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
      splitsByTx,
      budgets,
      recurringBills,
      goals,
      dueAlerts,
      plans,
      installmentsReady,
      reminders,
      payRecurringBill,
      pay,
      installmentForm,
      openInstallment,
      closeInstallment,
      quickAddPrefill,
      getRate,
      toBase,
      money,
      netWorth,
      baseCurrency,
      privacyMode,
      togglePrivacyMode,
      authReady,
      userId,
      loadedUserId,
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
