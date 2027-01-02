export function errorMessage(err: unknown, fallback: string): string {
  const { message, code } = (err ?? {}) as { message?: string; code?: string };
  const text = message || fallback;
  return code ? `${text} (${code})` : text;
}
