"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Trash2, X } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { getApproxRate, getCurrencyInfo } from "@/lib/currency";
import { getIconComponent } from "@/lib/icons";
import type { TransactionType } from "@/lib/types";
import { useMoniq } from "@/context/MoniqContext";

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

  const supabase = getSupabase();
  const amountRef = useRef<HTMLInputElement>(null);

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

  // Initialize form whenever modal opens
  useEffect(() => {
    if (!quickAddOpen) return;
    setError(null);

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
      setTimeout(() => amountRef.current?.focus(), 60);
    }
  }, [quickAddOpen, editingTransaction, accounts, lastAccountId]);

  // Auto-update exchange rate when account currency differs from baseCurrency
  useEffect(() => {
    if (!quickAddOpen || editingTransaction || !selectedAccount) return;
    const rate = getApproxRate(selectedAccount.currency, baseCurrency);
    setExchangeRate(String(rate));
  }, [selectedAccount, baseCurrency, quickAddOpen, editingTransaction]);

  // Auto-update target transfer amount when currencies differ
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

  const isForeignCurrency =
    selectedAccount && selectedAccount.currency !== baseCurrency;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      setError("Please enter a valid amount greater than 0.");
      return;
    }
    if (!accountId) {
      setError("Please select an account first.");
      return;
    }
    if (type === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setError("Please choose a different destination account.");
      return;
    }

    setSaving(true);
    try {
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const payload = {
        user_id: user.id,
        account_id: accountId,
        to_account_id: type === "transfer" ? toAccountId : null,
        category_id: type === "transfer" ? null : categoryId || null,
        type,
        amount: numAmount,
        currency: selectedAccount?.currency || baseCurrency,
        exchange_rate: Number(exchangeRate) || 1,
        to_amount:
          type === "transfer" ? Number(toAmount) || numAmount : null,
        date,
        payee: payee.trim() || null,
        note: note.trim() || null,
        tags,
      };

      if (editingTransaction) {
        const { error: updErr } = await supabase
          .from("transactions")
          .update(payload)
          .eq("id", editingTransaction.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase
          .from("transactions")
          .insert(payload);
        if (insErr) throw insErr;
        setLastAccountId(accountId);
      }

      await refreshData();
      closeQuickAdd();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTransaction) return;
    setSaving(true);
    try {
      await supabase
        .from("transactions")
        .delete()
        .eq("id", editingTransaction.id);
      await refreshData();
      closeQuickAdd();
    } finally {
      setSaving(false);
    }
  };

  const activeCurrencySymbol = getCurrencyInfo(
    selectedAccount?.currency || baseCurrency
  ).symbol;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4"
      onClick={closeQuickAdd}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-card border border-card-border p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">
            {editingTransaction ? "Edit Transaction" : "Quick Add"}
          </h2>
          <div className="flex items-center gap-1">
            {editingTransaction && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="p-2 rounded-xl text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                title="Delete"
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

        {/* Type Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-muted-bg rounded-xl mb-5">
          {(
            [
              { key: "expense", label: "Expense", activeCls: "bg-rose-500 text-white" },
              { key: "income", label: "Income", activeCls: "bg-emerald-600 text-white" },
              { key: "transfer", label: "Transfer", activeCls: "bg-indigo-600 text-white" },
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
          <div
            className={`grid gap-3 ${
              type === "transfer" ? "grid-cols-2" : "grid-cols-2"
            }`}
          >
            <div>
              <label className="block text-xs font-medium text-muted mb-1">
                {type === "transfer" ? "From Account" : "Account"}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                required
                className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                {accounts.length === 0 && (
                  <option value="">No accounts yet</option>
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
                  To Account
                </label>
                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="">Select target...</option>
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
                  Date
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

          {/* Multi-currency rate or Cross-currency transfer target amount */}
          {type === "transfer" &&
            selectedAccount &&
            targetAccount &&
            selectedAccount.currency !== targetAccount.currency && (
              <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/20 p-3 flex items-center justify-between gap-3">
                <span className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                  Received ({targetAccount.currency}):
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

          {/* Category Icon Grid (for Expense / Income) */}
          {type !== "transfer" && (
            <div>
              <label className="block text-xs font-medium text-muted mb-2">
                Category
              </label>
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
              {showMore ? "Hide details" : "Add payee, note, or tags"}
            </button>

            {showMore && (
              <div className="mt-3 space-y-3 pt-3 border-t border-card-border">
                {type === "transfer" && (
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">
                      Date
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
                      Payee / Merchant
                    </label>
                    <input
                      type="text"
                      value={payee}
                      onChange={(e) => setPayee(e.target.value)}
                      placeholder="e.g. Starbucks"
                      className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">
                      Tags (comma separated)
                    </label>
                    <input
                      type="text"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="work, coffee"
                      className="w-full rounded-xl border border-card-border bg-background px-3 py-2 text-sm outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    Note
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional description..."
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
            {saving
              ? "Saving..."
              : editingTransaction
              ? "Update Transaction"
              : `Save ${type.charAt(0).toUpperCase() + type.slice(1)}`}
          </button>
        </form>
      </div>
    </div>
  );
}
