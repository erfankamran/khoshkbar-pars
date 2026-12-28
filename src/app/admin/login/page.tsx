'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { apiGet, apiPost, ApiClientError, storeSessionToken } from '@/lib/api-client';
import { savePasswordCredential } from '@/lib/credential-client';
import { normalizePhone } from '@/lib/phone';

/**
 * ورود به پنل مدیریت با شماره موبایل (نام کاربری) و رمز عبور
 *
 * - بخش ورود پیامکی (OTP) پنهان شده است.
 * - اگر ADMIN_PASSWORD در سرور تنظیم نشده باشد و هیچ مدیری هنوز رمز عبور نداشته باشد،
 *   فرم «تنظیم رمز اولیه مدیر» یک بار نمایش داده می‌شود و پس از ثبت قفل می‌گردد.
 * - استفاده از <form method="post"> با name="username" / autoComplete="username" و
 *   name="password" / autoComplete="current-password" | "new-password" باعث ذخیره در Google Password Manager می‌شود.
 */

interface VerifyResponse {
  user: { phone?: string; fullName?: string | null; role: string };
  sessionToken?: string;
}

interface AdminSetupStatus {
  needsSetup: boolean;
}

export default function AdminLoginPage() {
  const router = useRouter();

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([
      apiGet<VerifyResponse>('/api/auth/me').catch(() => null),
      apiGet<AdminSetupStatus>('/api/auth/admin-setup').catch(() => ({ needsSetup: false })),
    ]).then(([meData, setupData]) => {
      if (!alive) return;
      if (meData?.user?.role === 'ADMIN') {
        router.replace('/admin');
        return;
      }
      setNeedsSetup(Boolean(setupData?.needsSetup));
      setChecking(false);
    });
    return () => {
      alive = false;
    };
  }, [router]);

  const handleSubmit = async () => {
    setError(null);
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      setError('شماره موبایل مدیر معتبر نیست — مثال: 09123456789');
      return;
    }

    if (needsSetup) {
      if (password.length < 6) {
        setError('رمز عبور باید حداقل ۶ کاراکتر باشد');
        return;
      }
      if (password !== confirmPassword) {
        setError('تکرار رمز عبور مطابقت ندارد');
        return;
      }
    } else if (!password) {
      setError('رمز عبور را وارد کنید');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/auth/admin-setup' : '/api/auth/login';
      const data = await apiPost<VerifyResponse>(endpoint, {
        phone: normalizedPhone,
        password,
      });

      await savePasswordCredential(normalizedPhone, password, data.user?.fullName);
      storeSessionToken(data.sessionToken);

      if (data.user?.role !== 'ADMIN') {
        await apiPost('/api/auth/logout').catch(() => undefined);
        setError('این حساب دسترسی مدیریتی ندارد');
        setSubmitting(false);
        return;
      }

      router.replace('/admin');
    } catch (e) {
      setError(
        e instanceof ApiClientError
          ? e.message
          : needsSetup
            ? 'تنظیم رمز اولیه ناموفق بود'
            : 'ورود ناموفق بود'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-brand-950 px-3.5 py-4">
      <div className="w-full max-w-[340px]">
        {/* برند */}
        <div className="mb-3.5 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-gold-400/15 text-xl font-black text-gold-300">
            پ
          </span>
          <h1 className="mt-2 text-base font-black text-white">پنل مدیریت پارس</h1>
          <p className="mt-0.5 text-[10.5px] text-brand-300">
            {needsSetup
              ? 'تنظیم اولیه رمز عبور برای حساب مدیر'
              : 'ورود با شماره موبایل و رمز عبور'}
          </p>
        </div>

        <div className="rounded-2xl border border-brand-900 bg-white p-3.5 shadow-float">
          {checking ? (
            <div className="flex items-center justify-center py-6 text-brand-600">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
            </div>
          ) : (
            <form
              method="post"
              action={needsSetup ? '/api/auth/admin-setup' : '/api/auth/login'}
              className="space-y-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSubmit();
              }}
            >
              {needsSetup && (
                <div className="rounded-xl border border-gold-300 bg-gold-50 px-2.5 py-2 text-[10.5px] font-bold leading-4 text-gold-900">
                  هنوز رمز عبوری برای مدیر تنظیم نشده است. شماره مدیر و رمز دلخواه خود را وارد کنید (پس از ثبت، این فرم قفل می‌شود).
                </div>
              )}

              <div>
                <label htmlFor="admin-username" className="mb-1 block text-[10.5px] font-bold text-ink-600">
                  شماره موبایل مدیر
                </label>
                <input
                  id="admin-username"
                  name="username"
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  autoComplete="username"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09123456789"
                  className="h-10 w-full rounded-xl border border-cream-200 bg-cream-50 px-3 text-center text-[13px] font-black tracking-widest text-ink-900 outline-none transition-colors placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-300 focus:border-brand-400"
                />
              </div>

              <div>
                <label htmlFor="admin-password" className="mb-1 block text-[10.5px] font-bold text-ink-600">
                  {needsSetup ? 'رمز عبور جدید' : 'رمز عبور'}
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    required
                    minLength={needsSetup ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={needsSetup ? 'حداقل ۶ کاراکتر' : '••••••••'}
                    className="h-10 w-full rounded-xl border border-cream-200 bg-cream-50 px-9 text-center text-[13px] font-bold text-ink-900 outline-none transition-colors placeholder:font-normal placeholder:text-ink-300 focus:border-brand-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'}
                    className="absolute top-1/2 left-2 -translate-y-1/2 rounded-lg p-1 text-ink-400 hover:bg-cream-200/70 hover:text-ink-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              {needsSetup && (
                <div>
                  <label htmlFor="admin-password-confirm" className="mb-1 block text-[10.5px] font-bold text-ink-600">
                    تکرار رمز عبور
                  </label>
                  <input
                    id="admin-password-confirm"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="تکرار رمز عبور"
                    className="h-10 w-full rounded-xl border border-cream-200 bg-cream-50 px-3 text-center text-[13px] font-bold text-ink-900 outline-none transition-colors placeholder:font-normal placeholder:text-ink-300 focus:border-brand-400"
                  />
                </div>
              )}

              {error && (
                <p role="alert" className="text-[10.5px] font-bold text-red-600">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-brand-600 text-[13px] font-black text-white shadow-card transition-all active:scale-[0.98] disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden />
                    {needsSetup ? 'ذخیره رمز و ورود به پنل' : 'ورود به پنل'}
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        <p className="mt-2.5 text-center text-[9.5px] leading-4 text-brand-400">
          همه تلاش‌های دسترسی در لاگ امنیتی ثبت می‌شود
        </p>
      </div>
    </div>
  );
}
