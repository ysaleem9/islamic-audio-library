"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Headphones,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
} from "lucide-react";

export default function AdminLoginPage() {
  const router = useRouter();
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [needsOwnerSetup, setNeedsOwnerSetup] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkStatus() {
      try {
        const res = await fetch("/api/auth/setup-status", { cache: "no-store" });
        if (res.ok && active) {
          const data = (await res.json()) as {
            needsOwnerSetup?: boolean;
            ownerEmail?: string;
          };
          if (data.needsOwnerSetup) {
            setNeedsOwnerSetup(true);
            if (data.ownerEmail) setEmail(data.ownerEmail);
          }
        }
      } catch {
        // Fallback to standard login form
      } finally {
        if (active) setCheckingSetup(false);
      }
    }
    void checkStatus();
    return () => {
      active = false;
    };
  }, []);

  const switchMode = (nextMode: "login" | "register") => {
    setAuthMode(nextMode);
    setError(null);
    setSuccessMsg(null);
    setPassword("");
    setConfirmPassword("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const isCreatingPassword = needsOwnerSetup || authMode === "register";
    if (isCreatingPassword) {
      if (password.length < 8) {
        setError("كلمة المرور يجب أن تتكون من 8 خانات على الأقل");
        return;
      }
      if (password !== confirmPassword) {
        setError("تأكيد كلمة المرور غير متطابق");
        return;
      }
    }

    setLoading(true);
    try {
      if (needsOwnerSetup) {
        const res = await fetch("/api/auth/setup-owner", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), password, confirmPassword }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setError(data.error || "تعذر إعداد كلمة المرور");
          return;
        }
        router.push("/admin");
        router.refresh();
        return;
      }

      if (authMode === "register") {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            displayName: displayName.trim(),
            email: email.trim(),
            password,
            confirmPassword,
          }),
        });
        const data = (await res.json()) as { error?: string; message?: string };
        if (!res.ok) {
          setError(data.error || "تعذر إرسال طلب التسجيل");
          return;
        }
        setSuccessMsg(
          data.message ||
            "تم تسجيل طلبك بنجاح وحالتك الآن «قيد الاعتماد». سيتمكن حسابك من الدخول فور موافقة المدير الرئيسي."
        );
        setDisplayName("");
        setEmail("");
        setPassword("");
        setConfirmPassword("");
        return;
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "بيانات الدخول غير صحيحة");
        return;
      }
      router.push("/admin");
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 islamic-pattern-dark">
      <div className="w-full max-w-md rounded-3xl border border-[#EBC6DD] bg-white shadow-lg overflow-hidden">
        <div className="bg-gradient-to-bl from-[#6F2B5F] via-[#8E3A7A] to-[#B8559B] text-white p-7 text-center relative">
          <div className="absolute inset-0 islamic-pattern pointer-events-none" />
          <div className="relative">
            <div className="w-12 h-12 rounded-2xl bg-white/15 mx-auto flex items-center justify-center mb-3">
              {needsOwnerSetup ? (
                <ShieldCheck className="w-6 h-6 text-[#FAF3F6]" />
              ) : authMode === "register" ? (
                <UserPlus className="w-6 h-6 text-[#FAF3F6]" />
              ) : (
                <Headphones className="w-6 h-6 text-[#FAF3F6]" />
              )}
            </div>
            <h1 className="font-serif-arabic text-2xl font-bold">
              {needsOwnerSetup
                ? "تفعيل حساب المدير الرئيسي"
                : authMode === "register"
                  ? "تسجيل مشرف فرعي جديد"
                  : "لوحة تحكم المكتبة الصوتية"}
            </h1>
            <p className="text-xs text-[#EBC6DD] mt-1">
              {needsOwnerSetup
                ? "قم بتحديد كلمة مرور قوية لحساب المدير الرئيسي للبدء"
                : authMode === "register"
                  ? "أنشئ حسابك وسيكون قيد الاعتماد من المدير الرئيسي"
                  : "تسجيل الدخول بالبريد الإلكتروني وكلمة المرور"}
            </p>
          </div>
        </div>

        {checkingSetup ? (
          <div className="p-10 flex items-center justify-center gap-2.5 text-sm text-[#8E3A7A] font-semibold">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>جارٍ التحقق من حالة الحساب...</span>
          </div>
        ) : (
          <div className="p-7 space-y-5">
            {!needsOwnerSetup && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#FAF3F6] border border-[#EBC6DD]">
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    authMode === "login"
                      ? "bg-[#8E3A7A] text-white shadow-xs"
                      : "text-[#6E4E65] hover:text-[#8E3A7A]"
                  }`}
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("register")}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    authMode === "register"
                      ? "bg-[#8E3A7A] text-white shadow-xs"
                      : "text-[#6E4E65] hover:text-[#8E3A7A]"
                  }`}
                >
                  تسجيل مشرف جديد
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {needsOwnerSetup && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 text-xs leading-relaxed">
                  <strong className="block font-bold mb-0.5">الإعداد للمرة الأولى:</strong>
                  يُسمح فقط للبريد الإلكتروني المعتمد للمدير الرئيسي بتحديد كلمة المرور، وبعدها لن
                  يُسمح لأي شخص بالدخول إلا بالبريد الإلكتروني وكلمة المرور.
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm leading-relaxed">
                  {error}
                </div>
              )}

              {successMsg && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 text-sm leading-relaxed flex items-start gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              {!needsOwnerSetup && authMode === "register" && (
                <div>
                  <label className="block text-sm font-medium text-[#2D1626] mb-1.5 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-[#8E3A7A]" />
                    <span>الاسم الكامل</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="مثال: أ. سارة أحمد"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#EBC6DD] focus:outline-none focus:border-[#8E3A7A]"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#2D1626] mb-1.5 flex items-center gap-1.5">
                  <Mail className="w-4 h-4 text-[#8E3A7A]" />
                  <span>البريد الإلكتروني</span>
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  dir="ltr"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#EBC6DD] focus:outline-none focus:border-[#8E3A7A] text-left"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#2D1626] mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-[#8E3A7A]" />
                  <span>
                    {needsOwnerSetup || authMode === "register"
                      ? "كلمة المرور (8 خانات على الأقل)"
                      : "كلمة المرور"}
                  </span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={needsOwnerSetup || authMode === "register" ? 8 : undefined}
                    autoComplete={
                      needsOwnerSetup || authMode === "register"
                        ? "new-password"
                        : "current-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full pl-4 pr-11 py-2.5 rounded-xl border border-[#EBC6DD] focus:outline-none focus:border-[#8E3A7A] text-left"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E4E65] hover:text-[#8E3A7A] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {(needsOwnerSetup || authMode === "register") && (
                <div>
                  <label className="block text-sm font-medium text-[#2D1626] mb-1.5">
                    تأكيد كلمة المرور
                  </label>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#EBC6DD] focus:outline-none focus:border-[#8E3A7A] text-left"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#8E3A7A] hover:bg-[#6F2B5F] text-white font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : authMode === "register" && !needsOwnerSetup ? (
                  <UserPlus className="w-4 h-4" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                <span>
                  {needsOwnerSetup
                    ? "حفظ كلمة المرور والدخول إلى لوحة التحكم"
                    : authMode === "register"
                      ? "إرسال طلب التسجيل للاعتماد"
                      : "دخول إلى لوحة التحكم"}
                </span>
              </button>

              <div className="text-center pt-1">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 text-sm text-[#8E3A7A] hover:underline"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>العودة إلى الموقع</span>
                </Link>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
