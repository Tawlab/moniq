"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { CheckCircle2, Info, RotateCcw, X, AlertCircle } from "lucide-react";

export interface ToastItem {
  id: string;
  message: string;
  variant?: "success" | "error" | "info";
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (item: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { ...item, id }]);
      const duration = item.onUndo ? 6000 : 3200;
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    },
    []
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Floating Toast Container */}
      <div className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto z-[60] flex flex-col gap-2 items-end pointer-events-none">
        {toasts.map((toast) => {
          const Icon =
            toast.variant === "error"
              ? AlertCircle
              : toast.variant === "info"
              ? Info
              : CheckCircle2;
          const iconColor =
            toast.variant === "error"
              ? "text-rose-500"
              : toast.variant === "info"
              ? "text-indigo-500"
              : "text-emerald-500";

          return (
            <div
              key={toast.id}
              className="pointer-events-auto w-full sm:w-auto sm:min-w-[280px] max-w-md rounded-2xl bg-card border border-card-border shadow-2xl px-4 py-3 flex items-center gap-3 animate-modal-in"
            >
              <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
              <span className="text-xs sm:text-sm font-medium flex-1">
                {toast.message}
              </span>
              {toast.onUndo && (
                <button
                  type="button"
                  onClick={async () => {
                    dismiss(toast.id);
                    await toast.onUndo?.();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 px-2.5 py-1 text-xs font-semibold transition cursor-pointer shrink-0"
                >
                  <RotateCcw className="h-3 w-3" />
                  {toast.undoLabel || "Undo"}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="text-muted hover:text-foreground cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
