"use client";

import { useMemo, useSyncExternalStore } from "react";
import { getTodayIso, parseIsoDate } from "@/lib/date";

const listeners = new Set<() => void>();
// Used only when localStorage is unavailable (e.g. blocked by the browser).
const memory = new Map<string, string>();

function subscribeStorage(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    memory.set(key, value);
  }
  listeners.forEach((notify) => notify());
}

/** A localStorage value; null while prerendering and during hydration. */
export function useStoredValue(key: string): string | null {
  return useSyncExternalStore(
    subscribeStorage,
    () => readStored(key),
    () => null
  );
}

function subscribeToday(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/** Today's local date, updated past midnight; "" while prerendering. */
export function useTodayIso(): string {
  return useSyncExternalStore(subscribeToday, getTodayIso, () => "");
}

/** Local midnight today; null while prerendering. */
export function useToday(): Date | null {
  const todayIso = useTodayIso();
  return useMemo(() => (todayIso ? parseIsoDate(todayIso) : null), [todayIso]);
}
