"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { useLanguage } from "@/context/LanguageContext";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  Sparkles,
  User,
} from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const supabase = getSupabase();
  const { t } = useLanguage();

  const [mode, setMode] = useState<"signin" | "signup" | "verify" | "forgot">(
    "signin"
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    if (authError) {
      setError(authError);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        normalizedEmail,
        { redirectTo: `${window.location.origin}/reset-password` }
      );
      if (resetErr) throw resetErr;
      setMessage(t("resetLinkSent"));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send reset email"
      );
    } finally {
      setLoading(false);
    }
  };

  return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    const normalizedEmail = email.trim().toLowerCase();

    try {
      if (mode === "signup") {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: `${window.location.origin}/`,
          },
        });
        if (signUpErr) throw signUpErr;

        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          setMode("signin");
          setError(t("errAlreadyRegistered"));
          return;
        }

        if (!data.session) {
          setEmail(normalizedEmail);
          setOtp("");
          setResendCooldown(60);
          setMode("verify");
          setMessage(`${t("msgOtpSent")} ${normalizedEmail}`);
        } else {
          router.replace("/");
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (signInErr) {
          if (signInErr.message.toLowerCase().includes("email not confirmed")) {
            setEmail(normalizedEmail);
            setOtp("");
            setMode("verify");
            setError(t("errNotConfirmed"));
            return;
          }
          throw signInErr;
        }
        router.replace("/");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = otp.replace(/\s+/g, "");
    if (token.length < 6) {
      setError(t("errEnterOtp"));
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    const normalizedEmail = email.trim().toLowerCase();

    try {
      let { data, error: verifyErr } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token,
        type: "signup",
      });

      if (verifyErr) {
        const fallback = await supabase.auth.verifyOtp({
          email: normalizedEmail,
          token,
          type: "email",
        });
        if (!fallback.error) {
          data = fallback.data;
          verifyErr = null;
        }
      }

      if (verifyErr) throw verifyErr;

      if (data.session) {
        router.replace("/");
      } else {
        setMode("signin");
        setMessage(t("msgVerifiedSignIn"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errInvalidOtp"));
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || loading) return;
    setLoading(true);
    setError(null);
    setMessage(null);

    const normalizedEmail = email.trim().toLowerCase();

    try {
      const { error: resendErr } = await supabase.auth.resend({
        type: "signup",
        email: normalizedEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
        },
      });
      if (resendErr) throw resendErr;
      setResendCooldown(60);
      setMessage(`${t("msgOtpResent")} ${normalizedEmail}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resend code");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        normalizedEmail,
        { redirectTo: `${window.location.origin}/reset-password` }
      );
      if (resetErr) throw resetErr;
      setMessage(t("resetLinkSent"));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send reset email"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 py-12 relative overflow-hidden">
      {/* Subtle Ambient Background Glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-80 w-80 rounded-full bg-emerald-500/15 blur-3xl animate-float-slow" />
      <div className="pointer-events-none absolute -bottom-32 right-10 h-72 w-72 rounded-full bg-teal-500/10 blur-3xl" />

      {/* Top-right Controls */}
      <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
        <ThemeToggle />
        <LanguageToggle />
      </div>

      <div className="w-full max-w-md relative z-10 animate-fade-up">
        {/* Brand */}
        <div className="flex flex-col items-center mb-8">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20 mb-3">
            <Sparkles className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Moniq</h1>
          <p className="text-sm text-muted mt-1">{t("appTagline")}</p>
        </div>

        {/* Auth Card */}
        <div className="bg-card border border-card-border rounded-2xl p-6 sm:p-8 shadow-sm">
          {mode === "forgot" ? (
            <div>
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                  setMessage(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-foreground mb-4 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t("backToSignIn")}
              </button>

              <h2 className="text-base font-semibold mb-1">
                {t("resetPasswordTitle")}
              </h2>
              <p className="text-xs text-muted mb-5">
                {t("resetPasswordDesc")}
              </p>

              {error && (
                <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 px-4 py-3 text-sm text-rose-500">
                  {error}
                </div>
              )}
              {message && (
                <div className="mb-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-3 text-sm text-emerald-600 dark:text-emerald-400">
                  {message}
                </div>
              )}

              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">
                    {t("email")}
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-card-border bg-background pl-10 pr-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium py-2.5 text-sm transition cursor-pointer"
                >
                  {loading ? t("pleaseWait") : t("sendResetLink")}
                  {!loading && <ArrowRight className="h-4 w-4" />}
                </button>
              </form>
            </div>
          ) : mode !== "verify" ? (
            <>
              {/* Mode Tabs */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-muted-bg rounded-xl mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setError(null);
                    setMessage(null);
                  }}
                  className={`py-2 text-sm font-medium rounded-lg transition-all cursor-pointer ${
                    mode === "signin"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {t("signIn")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setError(null);
                    setMessage(null);
                  }}
                  className={`py-2 text-sm font-medium rounded-lg transition-all cursor-pointer ${
                    mode === "signup"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {t("createAccount")}
                </button>
              </div>

              {error && (
                <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 px-4 py-3 text-sm text-rose-500">
                  {error}
                </div>
              )}

              {message && (
                <div className="mb-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-3 text-sm text-emerald-600 dark:text-emerald-400">
                  {message}
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {mode === "signup" && (
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1.5">
                      {t("fullName")}
                    </label>
                    <div className="relative">
                      <User className="h-4 w-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={t("fullNamePlaceholder")}
                        className="w-full rounded-xl border border-card-border bg-background pl-10 pr-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">
                    {t("email")}
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-card-border bg-background pl-10 pr-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-muted">
                      {t("password")}
                    </label>
                    {mode === "signin" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode("forgot");
                          setError(null);
                          setMessage(null);
                        }}
                        className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {t("forgotPassword")}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-card-border bg-background pl-10 pr-10 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground transition cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium py-2.5 text-sm transition shadow-sm shadow-emerald-600/20 cursor-pointer"
                >
                  {loading
                    ? t("pleaseWait")
                    : mode === "signin"
                    ? t("signIn")
                    : t("continueSendOtp")}
                  {!loading && <ArrowRight className="h-4 w-4" />}
                </button>
              </form>
            </>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                  setMessage(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-foreground mb-4 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t("changeEmail")}
              </button>

              <div className="flex items-center gap-3 mb-4">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold">
                    {t("verifyYourEmail")}
                  </h2>
                  <p className="text-xs text-muted">
                    {t("enterOtpSentTo")}{" "}
                    <span className="font-medium text-foreground">{email}</span>
                  </p>
                </div>
              </div>

              {error && (
                <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 px-4 py-3 text-sm text-rose-500">
                  {error}
                </div>
              )}

              {message && (
                <div className="mb-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-3 text-sm text-emerald-600 dark:text-emerald-400">
                  {message}
                </div>
              )}

              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">
                    {t("verificationCode")}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    maxLength={8}
                    value={otp}
                    onChange={(e) =>
                      setOtp(e.target.value.replace(/[^0-9]/g, ""))
                    }
                    placeholder="123456"
                    autoFocus
                    className="w-full rounded-xl border border-card-border bg-background px-4 py-3 text-center text-2xl font-bold tracking-[0.4em] tabular-nums outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || otp.length < 6}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium py-2.5 text-sm transition shadow-sm shadow-emerald-600/20 cursor-pointer"
                >
                  {loading ? t("verifying") : t("verifyCreateAccount")}
                  {!loading && <ArrowRight className="h-4 w-4" />}
                </button>
              </form>

              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || loading}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-emerald-500 disabled:opacity-50 transition cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {resendCooldown > 0
                    ? `${t("resendIn")} ${resendCooldown}${t("seconds")}`
                    : t("resendCode")}
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-muted mt-6">{t("rlsFooter")}</p>
      </div>
    </div>
  );
}
