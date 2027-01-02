"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getTodayIso } from "@/lib/date";
import { saveTransaction, type SplitInput } from "@/lib/db";
import { errorMessage } from "@/lib/errors";
import { ChevronDown, ChevronUp, Mic, MicOff, Plus, Split, Trash2, X } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { getCurrencyInfo } from "@/lib/currency";
import { getIconComponent } from "@/lib/icons";
import { parseInstallmentTranscript } from "@/lib/voiceInstallment";
import { parseVoiceTranscript } from "@/lib/voiceParser";
import type { TransactionType } from "@/lib/types";
import { useMoniq } from "@/context/MoniqContext";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";

interface SplitDraft {
  category_id: string;
  amount: string;
  note: string;
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
    length: number;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function QuickAddModal() {
  const { user, quickAddOpen, editingTransaction } = useMoniq();
  if (!quickAddOpen || !user) return null;
  // Mounted per opening, so a background data refresh never resets the form.
  return <QuickAddForm key={editingTransaction?.id ?? "new"} />;
}

function QuickAddForm() {
  const {
    user,
    accounts,
    categories,
    splitsByTx,
    baseCurrency,
    getRate,
    editingTransaction,
    quickAddPrefill: prefill,
    openInstallment,
    closeQuickAdd,
    refreshData,
    lastAccountId,
    setLastAccountId,
  } = useMoniq();
  const { locale, t } = useLanguage();
  const { showToast } = useToast();

  const supabase = getSupabase();
  const amountRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const manualStopRef = useRef(false);
  const accumulatedTranscriptRef = useRef("");
  const latestTranscriptRef = useRef("");

  const [listening, setListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState("");

  const editing = editingTransaction;
  const savedSplits = (editing && splitsByTx.get(editing.id)) || [];

  const [type, setType] = useState<TransactionType>(
    editing?.type ?? prefill?.type ?? "expense"
  );
  const [amount, setAmount] = useState(
    String(editing?.amount ?? prefill?.amount ?? "")
  );
  // null means "not chosen": fall back to a default that follows other fields
  const [chosenAccountId, setChosenAccountId] = useState<string | null>(
    editing?.account_id ?? prefill?.account_id ?? null
  );
  const [chosenToAccountId, setChosenToAccountId] = useState<string | null>(
    editing ? editing.to_account_id || "" : prefill?.to_account_id ?? null
  );
  const [categoryId, setCategoryId] = useState(editing?.category_id || "");
  const [customRate, setCustomRate] = useState<string | null>(() => {
    const account = accounts.find((a) => a.id === editing?.account_id);
    const rateStillApplies =
      editing &&
      (!editing.base_currency || editing.base_currency === baseCurrency) &&
      (!account || account.currency === editing.currency);
    return rateStillApplies ? String(editing.exchange_rate || 1) : null;
  });
  const [customToAmount, setCustomToAmount] = useState<string | null>(() => {
    const received = editing ? editing.to_amount : prefill?.to_amount;
    return received != null ? String(received) : null;
  });
  const [date, setDate] = useState(() => editing?.date ?? getTodayIso());
  const [payee, setPayee] = useState(editing?.payee || "");
  const [note, setNote] = useState(editing?.note || "");
  const [tagsInput, setTagsInput] = useState((editing?.tags || []).join(", "));
  const [showMore, setShowMore] = useState(
    Boolean(editing?.payee || editing?.note || editing?.tags?.length)
  );
  const [splitMode, setSplitMode] = useState(savedSplits.length > 0);
  const [splits, setSplits] = useState<SplitDraft[]>(() =>
    savedSplits.map((s) => ({
      category_id: s.category_id || "",
      amount: String(s.amount),
      note: s.note || "",
    }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accountId =
    chosenAccountId ??
    (accounts.find((a) => a.id === lastAccountId) ?? accounts[0])?.id ??
    "";
  const toAccountId =
    chosenToAccountId ?? accounts.find((a) => a.id !== accountId)?.id ?? "";

  const setAccountId = (id: string) => {
    setChosenAccountId(id);
    setCustomRate(null);
    setCustomToAmount(null);
  };
  const setToAccountId = (id: string) => {
    setChosenToAccountId(id);
    setCustomToAmount(null);
  };

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === accountId),
    [accounts, accountId]
  );

  const targetAccount = useMemo(
    () => accounts.find((a) => a.id === toAccountId),
    [accounts, toAccountId]
  );

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type]
  );

  // Editing may involve an archived account, which is not in `accounts`.
  const currency =
    selectedAccount?.currency ?? editing?.currency ?? baseCurrency;
  const exchangeRate =
    currency === baseCurrency
      ? "1"
      : customRate ?? String(getRate(currency, baseCurrency));

  const isCrossCurrency =
    targetAccount !== undefined && targetAccount.currency !== currency;
  const convertedAmount = isCrossCurrency
    ? (Number(amount) || 0) * getRate(currency, targetAccount.currency)
    : 0;
  const toAmount = isCrossCurrency
    ? customToAmount ?? (convertedAmount > 0 ? convertedAmount.toFixed(2) : "")
    : targetAccount
    ? amount
    : customToAmount ?? amount;

  const isNew = !editing;
  useEffect(() => {
    if (!isNew) return;
    const timer = setTimeout(() => amountRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [isNew]);

  useEffect(
    () => () => {
      manualStopRef.current = true;
      recognitionRef.current?.stop();
    },
    []
  );

  if (!user) return null;

  const applyParsedTranscript = (fullText: string) => {
    const cleaned = fullText.trim();
    if (!cleaned) return;
    const plan =
      isNew &&
      parseInstallmentTranscript(cleaned, accounts, categories, getTodayIso());
    if (plan) {
      openInstallment(null, plan);
      return;
    }
    const parsed = parseVoiceTranscript(cleaned, accounts, categories);
    setType(parsed.type);
    if (parsed.amount != null) setAmount(String(parsed.amount));
    if (parsed.categoryId) setCategoryId(parsed.categoryId);
    if (parsed.accountId) setAccountId(parsed.accountId);
    if (parsed.toAccountId) setToAccountId(parsed.toAccountId);
    if (parsed.payee) setPayee(parsed.payee);
    if (parsed.date) setDate(parsed.date);
    setNote(parsed.note);
    setShowMore(true);
  };

  const toggleVoiceInput = () => {
    if (listening) {
      manualStopRef.current = true;
      recognitionRef.current?.stop();
      setListening(false);
      applyParsedTranscript(latestTranscriptRef.current);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError(t("voiceUnsupported"));
      return;
    }

    setError(null);
    setVoiceTranscript("");
    manualStopRef.current = false;
    accumulatedTranscriptRef.current = "";
    latestTranscriptRef.current = "";

    const startSession = () => {
      const recognition = new SpeechRec();
      recognition.lang = locale === "th" ? "th-TH" : "en-US";
      recognition.interimResults = true;
      recognition.continuous = true;

      recognition.onresult = (event) => {
        let sessionFinal = "";
        let sessionInterim = "";
        for (let i = 0; i < event.results.length; i++) {
          const chunk = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            sessionFinal += chunk + " ";
          } else {
            sessionInterim += chunk;
          }
        }
        const combined = `${accumulatedTranscriptRef.current} ${sessionFinal}${sessionInterim}`
          .replace(/\s+/g, " ")
          .trim();
        latestTranscriptRef.current = combined;
        setVoiceTranscript(combined);
      };

      recognition.onerror = () => {
        manualStopRef.current = true;
        setListening(false);
        setError(t("voiceError"));
      };

      recognition.onend = () => {
        if (!manualStopRef.current) {
          // Browser timed out on silence — keep accumulated text and continue listening until user clicks Stop
          accumulatedTranscriptRef.current = latestTranscriptRef.current;
          try {
            startSession();
          } catch {
            setListening(false);
          }
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    };

    setListening(true);
    startSession();
  };

  const isForeignCurrency = currency !== baseCurrency;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      setError(t("errValidAmount"));
      return;
    }
    if (!accountId) {
      setError(t("errSelectAccount"));
      return;
    }
    if (type === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setError(t("errDiffAccount"));
      return;
    }

    if (type !== "transfer" && splitMode) {
      const splitSum = splits.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      if (splits.length < 2 || Math.abs(splitSum - numAmount) > 0.01) {
        setError(t("splitMismatch"));
        return;
      }
    }

    setSaving(true);
    try {
      const tags = tagsInput
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);

      const primaryCatId =
        type === "transfer"
          ? null
          : splitMode
          ? splits[0]?.category_id || null
          : categoryId || null;

      const splitRows: SplitInput[] =
        type !== "transfer" && splitMode
          ? splits
              .filter((s) => Number(s.amount) > 0)
              .map((s) => ({
                category_id: s.category_id || null,
                amount: Number(s.amount),
                note: s.note.trim() || null,
              }))
          : [];

      await saveTransaction(
        supabase,
        user.id,
        editing?.id ?? null,
        {
          account_id: accountId,
          to_account_id: type === "transfer" ? toAccountId : null,
          category_id: primaryCatId,
          type,
          amount: numAmount,
          currency,
          exchange_rate: Number(exchangeRate) || 1,
          base_currency: baseCurrency,
          to_amount:
            type === "transfer" ? Number(toAmount) || numAmount : null,
          date,
          payee: payee.trim() || null,
          note: note.trim() || null,
          tags,
        },
        splitRows
      );
      if (!editing) setLastAccountId(accountId);

      await refreshData();
      showToast({ message: t("toastSaved"), variant: "success" });
      closeQuickAdd();
    } catch (err) {
      setError(errorMessage(err, t("saveFailed")));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTransaction) return;
    const backup = editingTransaction;
    // Deleting a transaction also deletes its splits, so keep them for undo.
    const backupSplits = savedSplits.map((s) => ({
      category_id: s.category_id,
      amount: Number(s.amount),
      note: s.note,
    }));
    setError(null);
    setSaving(true);
    try {
      const { error: delErr } = await supabase
        .from("transactions")
        .delete()
        .eq("id", editingTransaction.id);
      if (delErr) throw delErr;
      await refreshData();
      closeQuickAdd();
      showToast({
        message: t("toastDeleted"),
        variant: "info",
        undoLabel: t("undo"),
        onUndo: async () => {
          try {
            await saveTransaction(
              supabase,
              user.id,
              null,
              {
                account_id: backup.account_id,
                to_account_id: backup.to_account_id,
                category_id: backup.category_id,
                type: backup.type,
                amount: Number(backup.amount),
                currency: backup.currency,
                exchange_rate: Number(backup.exchange_rate) || 1,
                base_currency: backup.base_currency || baseCurrency,
                to_amount: backup.to_amount,
                date: backup.date,
                payee: backup.payee,
                note: backup.note,
                tags: backup.tags || [],
              },
              backupSplits
            );
          } catch (err) {
            showToast({
              message: errorMessage(err, t("restoreFailed")),
              variant: "error",
            });
            return;
          }
          await refreshData();
          showToast({ message: t("toastRestored"), variant: "success" });
        },
      });
    } catch (err) {
      setError(errorMessage(err, t("deleteFailed")));
    } finally {
      setSaving(false);
    }
  };

  const activeCurrencySymbol = getCurrencyInfo(currency).symbol;

  const saveLabel = editingTransaction
    ? t("updateTransaction")
    : type === "income"
    ? t("saveIncome")
    : type === "transfer"
    ? t("saveTransfer")
    : t("saveExpense");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4 animate-backdrop-in"
      onClick={closeQuickAdd}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-card border border-card-border p-5 sm:p-6 shadow-2xl animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">
            {editingTransaction ? t("editTransaction") : t("quickAdd")}
          </h2>
          <div className="flex items-center gap-1">
            {editingTransaction && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="p-2 rounded-xl text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                title={t("delete")}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={closeQuickAdd}
              className="p-2 rounded-xl text-muted hover:text-foreground hover:bg-muted-bg transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Voice Auto-Fill Bar */}
        <div className="mb-4">
          <button
            type="button"
            onClick={toggleVoiceInput}
            className={`w-full flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-medium transition cursor-pointer ${
              listening
                ? "border-rose-500 bg-rose-500/15 text-rose-500 animate-pulse"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15"
            }`}
          >
            {listening ? (
              <MicOff className="h-4 w-4" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
            <span>
              {listening ? t("voiceBtnListening") : t("voiceBtnIdle")}
            </span>
          </button>

          {voiceTranscript ? (
            <div className="mt-2 rounded-xl bg-muted-bg/80 border border-card-border px-3 py-2 text-xs">
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                {t("voiceParsedBanner")}
              </p>
              <p className="text-foreground mt-0.5">&ldquo;{voiceTranscript}&rdquo;</p>
            </div>
          ) : (
            <p className="text-[11px] text-muted text-center mt-1.5">
              {t("voiceHint")}
            </p>
          )}
        </div>

        {/* Type Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-muted-bg rounded-xl mb-5">
          {(
            [
              {
                key: "expense",
                label: t("expense"),
                activeCls: "bg-rose-500 text-white",
              },
              {
                key: "income",
                label: t("income"),
                activeCls: "bg-emerald-600 text-white",
              },
              {
                key: "transfer",
                label: t("transfer"),
                activeCls: "bg-indigo-600 text-white",
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setType(tab.key);
                setCategoryId("");
              }}
              className={`py-2 text-xs sm:text-sm font-medium rounded-lg transition cursor-pointer ${
                type === tab.key
                  ? `${tab.activeCls} shadow-sm`
                  : "text-muted hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* One payment, or instalments in their own form */}
        {isNew && type === "expense" && (
          <div className="grid grid-cols-2 gap-1 p-1 -mt-3 mb-5 border border-card-border rounded-xl">
            <span className="py-1.5 text-center text-xs font-medium rounded-lg bg-muted-bg">
              {t("payOnce")}
            </span>
            <button
              type="button"
              onClick={() =>
                openInstallment(null, {
                  title: payee,
                  principal: Number(amount) || null,
                  accountId,
                  categoryId: categoryId || null,
                  firstDate: date,
                })
              }
              className="py-1.5 text-xs font-medium rounded-lg text-muted hover:text-foreground hover:bg-muted-bg transition cursor-pointer"
            >
              {t("payInstallments")}
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 px-3.5 py-2.5 text-xs text-rose-500">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          {/* Big Amount Input */}
          <div className="rounded-2xl bg-muted-bg/60 border border-card-border px-4 py-3 flex items-center gap-2">
            <span className="text-2xl font-bold text-muted">
              {activeCurrencySymbol}
            </span>
            <input
              ref={amountRef}
              type="number"
              step="any"
              min="0"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full bg-transparent text-3xl font-bold tabular-nums outline-none placeholder:text-muted/40"
            />
            <span className="text-xs font-semibold text-muted px-2 py-1 rounded-lg bg-card border border-card-border">
              {currency}
            </span>
          </div>

          {/* Account Selector */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">
                {type === "transfer" ? t("fromAccount") : t("account")}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                required
                className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                {accounts.length === 0 && (
                  <option value="">{t("noAccountsYet")}</option>
                )}
                {accountId && !selectedAccount && (
                  <option value={accountId}>{t("archivedAccount")}</option>
                )}
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </div>

            {type === "transfer" ? (
              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  {t("toAccount")}
                </label>
                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="">{t("selectTarget")}</option>
                  {toAccountId && !targetAccount && (
                    <option value={toAccountId}>{t("archivedAccount")}</option>
                  )}
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.currency})
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  {t("date")}
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                />
              </div>
            )}
          </div>

          {type === "transfer" &&
            isCrossCurrency && (
              <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/20 p-3 flex items-center justify-between gap-3">
                <span className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                  {t("receivedAmount")} ({targetAccount.currency}):
                </span>
                <input
                  type="number"
                  step="any"
                  value={toAmount}
                  onChange={(e) => setCustomToAmount(e.target.value)}
                  className="w-32 rounded-lg border border-card-border bg-card px-2.5 py-1 text-sm text-right tabular-nums outline-none"
                />
              </div>
            )}

          {type !== "transfer" && isForeignCurrency && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3 flex items-center justify-between gap-3">
              <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                1 {currency} = ? {baseCurrency}
              </span>
              <input
                type="number"
                step="any"
                value={exchangeRate}
                onChange={(e) => setCustomRate(e.target.value)}
                className="w-28 rounded-lg border border-card-border bg-card px-2.5 py-1 text-sm text-right tabular-nums outline-none"
              />
            </div>
          )}

          {/* Category Icon Grid OR Split Transaction Rows */}
          {type !== "transfer" && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-medium text-muted">
                  {t("category")}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (!splitMode) {
                      const total = Number(amount) || 0;
                      const half = total > 0 ? (total / 2).toFixed(2) : "";
                      setSplits([
                        {
                          category_id: categoryId || filteredCategories[0]?.id || "",
                          amount: half,
                          note: "",
                        },
                        {
                          category_id: filteredCategories[1]?.id || "",
                          amount: half,
                          note: "",
                        },
                      ]);
                      setSplitMode(true);
                    } else {
                      setSplitMode(false);
                      setSplits([]);
                    }
                  }}
                  className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-lg transition cursor-pointer ${
                    splitMode
                      ? "bg-indigo-500/15 text-indigo-500"
                      : "text-muted hover:text-foreground hover:bg-muted-bg"
                  }`}
                >
                  <Split className="h-3 w-3" />
                  {t("splitCategory")}
                </button>
              </div>

              {!splitMode ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-40 overflow-y-auto pr-0.5">
                  {filteredCategories.map((cat) => {
                    const Icon = getIconComponent(cat.icon);
                    const selected = categoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryId(cat.id)}
                        className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition cursor-pointer ${
                          selected
                            ? "border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500"
                            : "border-card-border hover:bg-muted-bg"
                        }`}
                      >
                        <div
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-white"
                          style={{ backgroundColor: cat.color || "#64748b" }}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <span className="text-[11px] font-medium leading-tight line-clamp-1">
                          {cat.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2 rounded-xl border border-card-border bg-muted-bg/40 p-3">
                  {splits.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={row.category_id}
                        onChange={(e) =>
                          setSplits((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, category_id: e.target.value } : r
                            )
                          )
                        }
                        className="flex-1 rounded-lg border border-card-border bg-background px-2.5 py-1.5 text-xs outline-none"
                      >
                        <option value="">{t("selectCategory")}</option>
                        {filteredCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.amount}
                        onChange={(e) =>
                          setSplits((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, amount: e.target.value } : r
                            )
                          )
                        }
                        placeholder="0.00"
                        className="w-24 rounded-lg border border-card-border bg-background px-2.5 py-1.5 text-xs text-right tabular-nums outline-none"
                      />
                      {splits.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSplits((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1 text-muted hover:text-rose-500 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setSplits((prev) => [
                          ...prev,
                          { category_id: "", amount: "", note: "" },
                        ])
                      }
                      className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      {t("addSplitRow")}
                    </button>
                    <span className="text-muted tabular-nums">
                      {t("splitRemaining")}:{" "}
                      {(
                        (Number(amount) || 0) -
                        splits.reduce((s, r) => s + (Number(r.amount) || 0), 0)
                      ).toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Collapsible Extra Details */}
          <div>
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-muted hover:text-foreground transition cursor-pointer"
            >
              {showMore ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              {showMore ? t("hideDetails") : t("addMoreDetails")}
            </button>

            {showMore && (
              <div className="mt-3 space-y-3 pt-3 border-t border-card-border">
                {type === "transfer" && (
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">
                      {t("date")}
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm outline-none"
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">
                      {t("payee")}
                    </label>
                    <input
                      type="text"
                      value={payee}
                      onChange={(e) => setPayee(e.target.value)}
                      placeholder={t("payeePlaceholder")}
                      className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">
                      {t("tags")}
                    </label>
                    <input
                      type="text"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder={t("tagsPlaceholder")}
                      className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    {t("note")}
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={t("notePlaceholder")}
                    className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || accounts.length === 0}
            className={`w-full rounded-xl py-3 text-sm font-semibold text-white transition shadow-sm cursor-pointer disabled:opacity-50 ${
              type === "income"
                ? "bg-emerald-600 hover:bg-emerald-500"
                : type === "transfer"
                ? "bg-indigo-600 hover:bg-indigo-500"
                : "bg-rose-500 hover:bg-rose-400"
            }`}
          >
            {saving ? t("saving") : saveLabel}
          </button>
        </form>
      </div>
    </div>
  );
}
