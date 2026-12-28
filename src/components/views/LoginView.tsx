'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Eye,
  EyeOff,
  Fingerprint,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';
import { TopBar } from '@/components/shared/TopBar';
import { useKeyboardViewport } from '@/hooks/use-keyboard-viewport';
import { apiGet, apiPost, ApiClientError, storeSessionToken } from '@/lib/api-client';
import { savePasswordCredential } from '@/lib/credential-client';
import {
  loginWithPasskey,
  registerPasskey,
  webAuthnSupported,
} from '@/lib/webauthn-client';
import { toFaDigits } from '@/lib/fa';
import { normalizePhone } from '@/lib/phone';
import { useAuthStore, type AuthUser } from '@/stores/auth-store';
import { useCartStore, type CartDTO } from '@/stores/cart-store';
import { useRouterStore } from '@/stores/router-store';

/**
 * ورود و ثبت‌نام با شماره موبایل (نام کاربری) و رمز عبور
 *
 * - بخش ورود پیامکی (OTP) پنهان شده و احراز هویت با یوزرنیم (شماره موبایل) + رمز عبور انجام می‌شود.
 * - ساختار استاندارد <form method="post"> همراه با name="username" / autoComplete="username"
 *   و name="password" / autoComplete="current-password" | "new-password" + Credential Management API
 *   باعث می‌شود مرورگر (Google Password Manager در Chrome و Android) ذخیره رمز عبور را پیشنهاد دهد.
 */

type Mode = 'login' | 'register';

interface AuthSuccessResponse {
  user: AuthUser;
  cart: CartDTO;
  sessionToken?: string;
}

export function LoginView({ redirect }: { redirect?: string }) {
  const back = useRouterStore((s) => s.back);
  const replace = useRouterStore((s) => s.replace);
  const push = useRouterStore((s) => s.push);
  const user = useAuthStore((s) => s.user);

  const [mode, setMode] = useState<Mode>('login');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // پشتیبانی Passkey (فقط سمت کلاینت چک می‌شود)
  const [passkeyReady, setPasskeyReady] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [offerPasskey, setOfferPasskey] = useState(false);
  const [passkeySaving, setPasskeySaving] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  // ——— فوکوس خودکار و تنظیم فضا هنگام باز شدن کیبورد موبایل ———
  const { keyboardInset, scrollFieldIntoView } = useKeyboardViewport();
  const fullNameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPasskeyReady(webAuthnSupported());
  }, []);

  useEffect(() => {
    if (user) return;
    const timer = window.setTimeout(() => {
      const target = mode === 'register' ? fullNameRef.current : phoneRef.current;
      target?.focus({ preventScroll: true });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [mode, user]);

  const navigateAfterLogin = () => {
    if (redirect === 'checkout') {
      replace({ view: 'checkout', key: 'checkout' });
    } else {
      back();
    }
  };

  const finishLogin = async (viaPasskey: boolean) => {
    if (!viaPasskey && passkeyReady) {
      try {
        const { passkeys } = await apiGet<{ passkeys: unknown[] }>('/api/user/passkeys');
        if (passkeys.length === 0) {
          setOfferPasskey(true);
          return;
        }
      } catch {
        /* بدون دیالوگ ادامه می‌دهیم */
      }
    }
    navigateAfterLogin();
  };

  const handlePasskeyLogin = async () => {
    setPasskeyError(null);
    setPasskeyBusy(true);
    try {
      const data = await loginWithPasskey();
      useAuthStore.getState().setUser(data.user as AuthUser);
      useCartStore.getState().applyServerCart(data.cart as CartDTO);
      storeSessionToken(data.sessionToken);
      setPasskeyBusy(false);
      navigateAfterLogin();
    } catch (e) {
      setPasskeyBusy(false);
      setPasskeyError(
        e instanceof ApiClientError ? e.message : 'ورود با Passkey ناموفق بود'
      );
    }
  };

  const savePasskey = async () => {
    setPasskeySaving(true);
    try {
      await registerPasskey();
      toast.success('روش ورود در دستگاه ذخیره شد');
    } catch {
      toast.error('ثبت روش ورود انجام نشد — از بخش «امنیت حساب» می‌توانید دوباره تلاش کنید');
    } finally {
      setPasskeySaving(false);
      setOfferPasskey(false);
      navigateAfterLogin();
    }
  };

  // ——— کاربر واردشده → کارت وضعیت ———
  if (user) {
    return (
      <div className="min-h-full">
        <TopBar title="ورود | ثبت‌نام" />
        <div className="px-4 pt-8 text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-50 text-brand-500">
            <Smartphone className="h-8 w-8" strokeWidth={1.6} aria-hidden />
          </span>
          <h2 className="mt-4 text-base font-black text-ink-900">وارد حساب خود هستید</h2>
          <p className="mt-1 text-xs text-ink-500">
            {`با شماره ${toFaDigits(user.phone.slice(0, 4))} ${toFaDigits(user.phone.slice(4, 7))} ${toFaDigits(user.phone.slice(7))}`}
          </p>
          <button
            type="button"
            onClick={back}
            className="mt-6 h-12 w-full rounded-2xl bg-brand-500 text-sm font-black text-white shadow-card transition-all active:scale-[0.98] active:bg-brand-700"
          >
            بازگشت به فروشگاه
          </button>
        </div>
        {offerPasskey && (
          <PasskeyOfferDialog
            saving={passkeySaving}
            onSave={() => void savePasskey()}
            onLater={() => {
              setOfferPasskey(false);
              navigateAfterLogin();
            }}
          />
        )}
      </div>
    );
  }

  const handleSubmit = async () => {
    setFormError(null);
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      setFormError('شماره موبایل معتبر نیست — مثال: 09123456789');
      return;
    }
    if (mode === 'register' && fullName.trim().length > 0 && fullName.trim().length < 2) {
      setFormError('نام و نام خانوادگی حداقل ۲ کاراکتر باشد');
      return;
    }
    if (mode === 'login' && password.length === 0) {
      setFormError('رمز عبور را وارد کنید');
      return;
    }
    if (mode === 'register' && password.length < 6) {
      setFormError('رمز عبور باید حداقل ۶ کاراکتر باشد');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { phone: normalizedPhone, password }
          : {
              phone: normalizedPhone,
              password,
              ...(fullName.trim() ? { fullName: fullName.trim() } : {}),
            };
      const data = await apiPost<AuthSuccessResponse>(endpoint, payload);

      // درخواست ذخیرهٔ شماره موبایل و رمز عبور در Google Password Manager / مرورگر
      await savePasswordCredential(normalizedPhone, password, data.user.fullName);

      useAuthStore.getState().setUser(data.user);
      useCartStore.getState().applyServerCart(data.cart);
      storeSessionToken(data.sessionToken);
      setSubmitting(false);
      await finishLogin(false);
    } catch (e) {
      setSubmitting(false);
      setFormError(
        e instanceof ApiClientError
          ? e.message
          : mode === 'login'
            ? 'ورود ناموفق بود'
            : 'ثبت‌نام ناموفق بود'
      );
    }
  };

  return (
    <div className="flex min-h-full flex-col">
      {/* ——— نوار فشرده: بازگشت + عنوان + سوئیچ ورود/ثبت‌نام بدون اسکرول ——— */}
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-cream-200 bg-cream-50/95 px-3 py-2 backdrop-blur">
        <button
          type="button"
          onClick={back}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white shadow-card transition-transform active:scale-90"
          aria-label="بازگشت"
        >
          <ChevronRight className="h-4.5 w-4.5 text-ink-700" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[13px] font-black leading-tight text-ink-900">
            {mode === 'login' ? 'ورود به حساب' : 'ساخت حساب جدید'}
          </h1>
          <p className="truncate text-[10px] leading-tight text-ink-500">
            {mode === 'login'
              ? 'شماره موبایل و رمز عبور'
              : 'عضویت سریع با موبایل'}
          </p>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Lock className="h-4 w-4" strokeWidth={1.8} aria-hidden />
        </span>
      </div>

      <div
        className="mx-auto w-full max-w-[380px] px-3.5 pt-2.5 pb-2"
        style={keyboardInset ? { paddingBottom: Math.min(keyboardInset, 160) } : undefined}
      >
        {/* ——— سوئیچ فشرده ورود / ثبت‌نام ——— */}
        <div className="grid grid-cols-2 rounded-xl border border-cream-200 bg-cream-50 p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setFormError(null);
            }}
            className={`h-8 rounded-lg text-[11.5px] font-black transition-all ${
              mode === 'login'
                ? 'bg-white text-brand-700 shadow-card'
                : 'text-ink-500 hover:text-ink-700'
            }`}
          >
            ورود
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setFormError(null);
            }}
            className={`h-8 rounded-lg text-[11.5px] font-black transition-all ${
              mode === 'register'
                ? 'bg-white text-brand-700 shadow-card'
                : 'text-ink-500 hover:text-ink-700'
            }`}
          >
            ثبت‌نام
          </button>
        </div>

        {/* ——— فرم فشرده و استاندارد برای ذخیره خودکار در Google Password Manager ——— */}
        <form
          method="post"
          action={mode === 'login' ? '/api/auth/login' : '/api/auth/register'}
          className="mt-2.5 space-y-2 rounded-2xl border border-cream-200 bg-white p-3 shadow-card"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          {mode === 'register' && (
            <div>
              <label
                htmlFor="login-fullname"
                className="mb-0.5 block text-[10.5px] font-bold text-ink-600"
              >
                نام و نام خانوادگی (اختیاری)
              </label>
              <input
                ref={fullNameRef}
                id="login-fullname"
                name="name"
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    phoneRef.current?.focus();
                  }
                }}
                placeholder="مثلاً علی رضایی"
                maxLength={60}
                className="h-9 w-full rounded-xl border border-cream-200 bg-cream-50/40 px-3 text-[12.5px] font-bold text-ink-900 outline-none transition-colors placeholder:font-normal placeholder:text-ink-300 focus:border-brand-400 focus:bg-white"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="login-username"
              className="mb-0.5 block text-[10.5px] font-bold text-ink-600"
            >
              شماره موبایل
            </label>
            <input
              ref={phoneRef}
              id="login-username"
              name="username"
              type="tel"
              inputMode="tel"
              dir="ltr"
              autoComplete="username"
              enterKeyHint="next"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  passwordRef.current?.focus();
                }
              }}
              placeholder="09123456789"
              className="h-10 w-full rounded-xl border border-cream-200 bg-cream-50/40 px-3 text-center text-[13px] font-black tracking-widest text-ink-900 outline-none transition-colors placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-300 focus:border-brand-400 focus:bg-white"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-0.5 block text-[10.5px] font-bold text-ink-600"
            >
              رمز عبور
            </label>
            <div className="relative">
              <input
                ref={passwordRef}
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                enterKeyHint="go"
                required
                minLength={mode === 'register' ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                placeholder={mode === 'register' ? 'حداقل ۶ کاراکتر' : '••••••••'}
                className="h-10 w-full rounded-xl border border-cream-200 bg-cream-50/40 px-9 text-center text-[13px] font-bold text-ink-900 outline-none transition-colors placeholder:font-normal placeholder:text-ink-300 focus:border-brand-400 focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'}
                className="absolute top-1/2 left-2 -translate-y-1/2 rounded-lg p-1 text-ink-400 transition-colors hover:bg-cream-100 hover:text-ink-700"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden />
                )}
              </button>
            </div>
          </div>

          {formError && (
            <p role="alert" className="rounded-lg bg-red-50 px-2.5 py-1.5 text-center text-[10.5px] font-bold text-red-600">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-brand-500 text-[13px] font-black text-white shadow-card transition-all active:scale-[0.98] active:bg-brand-700 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : mode === 'login' ? (
              'ورود'
            ) : (
              'ثبت‌نام و ورود'
            )}
          </button>

          {/* ——— ورود سریع با Passkey (در صورت پشتیبانی مرورگر) ——— */}
          {passkeyReady && (
            <div>
              <button
                type="button"
                onClick={() => void handlePasskeyLogin()}
                disabled={passkeyBusy || submitting}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50/50 text-[11.5px] font-bold text-brand-700 transition-all active:scale-[0.98] disabled:opacity-60"
              >
                {passkeyBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  <>
                    <Fingerprint className="h-3.5 w-3.5" aria-hidden />
                    ورود سریع با Passkey
                  </>
                )}
              </button>
              {passkeyError && (
                <p role="alert" className="mt-1 text-center text-[10.5px] font-bold text-red-600">
                  {passkeyError}
                </p>
              )}
            </div>
          )}
        </form>

        <p className="mt-2 text-center text-[9.5px] leading-4 text-ink-400">
          با ادامه،{' '}
          <button
            type="button"
            onClick={() => push({ view: 'page', params: { slug: 'terms' }, key: 'page:terms' })}
            className="font-bold text-brand-600 underline decoration-brand-300 underline-offset-2"
          >
            قوانین فروشگاه پارس
          </button>{' '}
          را می‌پذیرید.
        </p>
      </div>

      {offerPasskey && (
        <PasskeyOfferDialog
          saving={passkeySaving}
          onSave={() => void savePasskey()}
          onLater={() => {
            setOfferPasskey(false);
            navigateAfterLogin();
          }}
        />
      )}
    </div>
  );
}

/** دیالوگ پیشنهاد ذخیره Passkey پس از ورود موفق */
function PasskeyOfferDialog({
  saving,
  onSave,
  onLater,
}: {
  saving: boolean;
  onSave: () => void;
  onLater: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/40 px-4 pb-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="پیشنهاد ذخیره روش ورود"
    >
      <div className="w-full max-w-md rounded-3xl border border-cream-200 bg-white p-5 shadow-card">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-500">
          <ShieldCheck className="h-7 w-7" strokeWidth={1.6} aria-hidden />
        </span>
        <p className="mt-3 text-center text-sm font-black text-ink-900">
          برای ورود سریع‌تر و امن‌تر، کلید ورود خود را ذخیره کنید
        </p>
        <p className="mt-1.5 text-center text-[11px] leading-5 text-ink-500">
          دفعه بعد می‌توانید با اثر انگشت، چهره یا PIN دستگاه وارد شوید.
          ذخیره در Google Password Manager، iCloud Keychain یا گذرواژه‌بان
          سازگارِ دستگاه شما انجام می‌شود.
        </p>
        <div className="mt-4 space-y-2">
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 text-sm font-black text-white shadow-card transition-all active:scale-[0.98] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden />}
            ذخیره کلید ورود
          </button>
          <button
            type="button"
            onClick={onLater}
            className="h-11 w-full rounded-2xl text-[12.5px] font-bold text-ink-500 transition-colors hover:bg-cream-100"
          >
            بعداً
          </button>
        </div>
      </div>
    </div>
  );
}
