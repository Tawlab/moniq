"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Mic, MicOff, Plus, Split, Trash2, X } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { getApproxRate, getCurrencyInfo } from "@/lib/currency";
import { getIconComponent } from "@/lib/icons";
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
  const {
    user,
    accounts,
    categories,
    baseCurrency,
    quickAddOpen,
    editingTransaction,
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

  const [type, setType] = useState<TransactionType>("expense");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [exchangeRate, setExchangeRate] = useState("1");
  const [toAmount, setToAmount] = useState("");
  const [date, setDate] = useState("");
  const [payee, setPayee] = useState("");
  const [note, setNote] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [splitMode, setSplitMode] = useState(false);
  const [splits, setSplits] = useState<SplitDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => {
    if (!quickAddOpen) {
      manualStopRef.current = true;
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    setError(null);
    setVoiceTranscript("");
    accumulatedTranscriptRef.current = "";
    latestTranscriptRef.current = "";

    if (editingTransaction) {
      setType(editingTransaction.type);
      setAmount(String(editingTransaction.amount));
      setAccountId(editingTransaction.account_id);
      setToAccountId(editingTransaction.to_account_id || "");
      setCategoryId(editingTransaction.category_id || "");
      setExchangeRate(String(editingTransaction.exchange_rate || 1));
      setToAmount(
        editingTransaction.to_amount != null
          ? String(editingTransaction.to_amount)
          : ""
      );
      setDate(editingTransaction.date);
      setPayee(editingTransaction.payee || "");
      setNote(editingTransaction.note || "");
      setTagsInput((editingTransaction.tags || []).join(", "));
      setShowMore(
        Boolean(
          editingTransaction.payee ||
            editingTransaction.note ||
            (editingTransaction.tags && editingTransaction.tags.length > 0)
        )
      );
      setSplitMode(false);
      setSplits([]);
      supabase
        .from("transaction_splits")
        .select("*")
        .eq("transaction_id", editingTransaction.id)
        .then(({ data }) => {
          if (data && data.length > 0) {
            setSplitMode(true);
            setSplits(
              data.map((s) => ({
                category_id: s.category_id || "",
                amount: String(s.amount),
                note: s.note || "",
              }))
            );
          }
        });
    } else {
      setType("expense");
      setAmount("");
      const defaultAcc =
        accounts.find((a) => a.id === lastAccountId)?.id ||
        accounts[0]?.id ||
        "";
      setAccountId(defaultAcc);
      setToAccountId(accounts.find((a) => a.id !== defaultAcc)?.id || "");
      setCategoryId("");
      setDate(new Date().toISOString().slice(0, 10));
      setPayee("");
      setNote("");
      setTagsInput("");
      setToAmount("");
      setShowMore(false);
      setSplitMode(false);
      setSplits([]);
      setTimeout(() => amountRef.current?.focus(), 60);
    }
  }, [quickAddOpen, editingTransaction, accounts, lastAccountId]);

  useEffect(() => {
    if (!quickAddOpen || editingTransaction || !selectedAccount) return;
    const rate = getApproxRate(selectedAccount.currency, baseCurrency);
    setExchangeRate(String(rate));
  }, [selectedAccount, baseCurrency, quickAddOpen, editingTransaction]);

  useEffect(() => {
    if (
      type !== "transfer" ||
      !selectedAccount ||
      !targetAccount ||
      !amount ||
      editingTransaction
    )
      return;
    if (selectedAccount.currency === targetAccount.currency) {
      setToAmount(amount);
    } else {
      const rate = getApproxRate(
        selectedAccount.currency,
        targetAccount.currency
      );
      const calc = (Number(amount) || 0) * rate;
      setToAmount(calc > 0 ? calc.toFixed(2) : "");
    }
  }, [type, selectedAccount, targetAccount, amount, editingTransaction]);

  if (!quickAddOpen || !user) return null;

  const applyParsedTranscript = (fullText: string) => {
    const cleaned = fullText.trim();
    if (!cleaned) return;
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

  const isForeignCurrency =
    selectedAccount && selectedAccount.currency !== baseCurrency;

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

      const payload = {
        user_id: user.id,
        account_id: accountId,
        to_account_id: type === "transfer" ? toAccountId : null,
        category_id: primaryCatId,
        type,
        amount: numAmount,
        currency: selectedAccount?.currency || baseCurrency,
        exchange_rate: Number(exchangeRate) || 1,
        to_amount: type === "transfer" ? Number(toAmount) || numAmount : null,
        date,
        payee: payee.trim() || null,
        note: note.trim() || null,
        tags,
      };

      let savedTxId = editingTransaction?.id || "";

      if (editingTransaction) {
        const { error: updErr } = await supabase
          .from("transactions")
          .update(payload)
          .eq("id", editingTransaction.id);
        if (updErr) throw updErr;
        await supabase
          .from("transaction_splits")
          .delete()
          .eq("transaction_id", editingTransaction.id);
      } else {
        const { data: inserted, error: insErr } = await supabase
          .from("transactions")
          .insert(payload)
          .select("id")
          .single();
        if (insErr) throw insErr;
        savedTxId = inserted.id;
        setLastAccountId(accountId);
      }

      if (type !== "transfer" && splitMode && savedTxId && splits.length > 0) {
        const splitRows = splits
          .filter((s) => Number(s.amount) > 0)
          .map((s) => ({
            transaction_id: savedTxId,
            category_id: s.category_id || null,
            amount: Number(s.amount),
            note: s.note.trim() || null,
          }));
        if (splitRows.length > 0) {
          const { error: spErr } = await supabase
            .from("transaction_splits")
            .insert(splitRows);
          if (spErr) throw spErr;
        }
      }

      await refreshData();
      showToast({ message: t("toastSaved"), variant: "success" });
      closeQuickAdd();
    } catch (err) {
      const msg = (err as { message?: string })?.message || "Failed to save";
      const code = (err as { code?: string })?.code;
      setError(code ? `${msg} (${code})` : msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTransaction) return;
    const backup = { ...editingTransaction };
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
          const { id: _ignoreId, created_at: _ignoreCreated, ...rest } = backup;
          await supabase.from("transactions").insert(rest);
          await refreshData();
          showToast({ message: t("toastRestored"), variant: "success" });
        },
      });
    } finally {
      setSaving(false);
    }
  };

  const activeCurrencySymbol = getCurrencyInfo(
    selectedAccount?.currency || baseCurrency
  ).symbol;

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
              {selectedAccount?.currency || baseCurrency}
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
            selectedAccount &&
            targetAccount &&
            selectedAccount.currency !== targetAccount.currency && (
              <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/20 p-3 flex items-center justify-between gap-3">
                <span className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                  {t("receivedAmount")} ({targetAccount.currency}):
                </span>
                <input
                  type="number"
                  step="any"
                  value={toAmount}
                  onChange={(e) => setToAmount(e.target.value)}
                  className="w-32 rounded-lg border border-card-border bg-card px-2.5 py-1 text-sm text-right tabular-nums outline-none"
                />
              </div>
            )}

          {type !== "transfer" && isForeignCurrency && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3 flex items-center justify-between gap-3">
              <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                1 {selectedAccount.currency} = ? {baseCurrency}
              </span>
              <input
                type="number"
                step="any"
                value={exchangeRate}
                onChange={(e) => setExchangeRate(e.target.value)}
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
