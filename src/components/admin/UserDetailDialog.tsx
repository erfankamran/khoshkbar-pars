'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Briefcase,
  CalendarClock,
  ChevronDown,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Save,
  ShieldAlert,
  ShoppingCart,
  Star,
  Trash2,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Pill, mutationError, ORDER_STATUS_LABELS, ORDER_STATUS_TONES } from '@/components/admin/kit';
import { apiGet, apiPatch, apiPost } from '@/lib/api-client';
import { formatPrice, toFaDigits } from '@/lib/fa';
import { formatJalaliDate } from '@/lib/jalali';
import { cn } from '@/lib/utils';

/**
 * جزئیات کاربر — دیالوگ مشترک داشبورد و صفحه کاربران
 * پروفایل + یادداشت خصوصی مدیر + آمار خرید + سوابق نظرات و پیام‌ها + سفارش‌های اخیر + آدرس‌ها + مسدودسازی سریع
 * داده از GET /api/admin/users/[id] — دسترسی فقط مدیر (سرور)
 */

export interface UserDetailData {
  user: {
    id: string;
    phone: string;
    firstName: string | null;
    lastName: string | null;
    fullName: string | null;
    email: string | null;
    avatarUrl: string | null;
    role: string;
    isActive: boolean;
    phoneVerifiedAt: string | null;
    lastLoginAt: string | null;
    createdAt: string;
    adminNote: string | null;
    adminNoteUpdatedAt: string | null;
    _count: { orders: number; addresses: number; reviews: number };
  };
  stats: {
    totalSpentToman: number;
    paidCount: number;
    pendingCount: number;
    canceledCount: number;
    totalCount: number;
    lastOrderAt: string | null;
  };
  recentOrders: Array<{
    id: string;
    code: string;
    status: string;
    totalToman: number;
    discountToman: number;
    paymentMethod: string | null;
    paymentStatus: string;
    createdAt: string;
    _count: { items: number };
  }>;
  addresses: Array<{
    id: string;
    title: string;
    receiverName: string;
    receiverPhone: string;
    province: string;
    city: string;
    postalCode: string | null;
    fullAddress: string;
    isDefault: boolean;
  }>;
  reviews: Array<{
    id: string;
    rating: number;
    comment: string | null;
    isApproved: boolean;
    adminReply: string | null;
    adminReplyAt: string | null;
    createdAt: string;
    product: { id: string; slug: string; title: string };
  }>;
  orderNotes: Array<{
    id: string;
    code: string;
    status: string;
    customerNote: string | null;
    adminNote: string | null;
    createdAt: string;
  }>;
  partnerRequest: {
    id: string;
    status: string;
    businessName: string;
    message: string | null;
    reviewNote: string | null;
    reviewedAt: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  contactMessages?: Array<{
    id: string;
    subject: string;
    message: string;
    status: string;
    adminReply: string | null;
    repliedAt: string | null;
    createdAt: string;
  }>;
}

const PAYMENT_LABELS: Record<string, string> = {
  UNPAID: 'پرداخت‌نشده',
  PAID: 'پرداخت‌شده',
  FAILED: 'ناموفق',
  REFUNDED: 'بازگشت‌داده‌شده',
};

const PARTNER_STATUS_LABELS: Record<string, string> = {
  PENDING: 'در انتظار بررسی',
  APPROVED: 'تأییدشده',
  REJECTED: 'ردشده',
  REVOKED: 'لغوشده',
};

const PARTNER_STATUS_TONES: Record<string, 'gold' | 'green' | 'red' | 'ink'> = {
  PENDING: 'gold',
  APPROVED: 'green',
  REJECTED: 'red',
  REVOKED: 'ink',
};

export function UserDetailDialog({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [data, setData] = useState<UserDetailData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [historyTab, setHistoryTab] = useState<'reviews' | 'messages'>('reviews');
  const [expanded, setExpanded] = useState(false);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [resettingPass, setResettingPass] = useState(false);

  const load = async (notifyParent = false) => {
    setError(null);
    try {
      const d = await apiGet<UserDetailData>(`/api/admin/users/${id}`);
      setData(d);
      setNoteInput(d.user.adminNote ?? '');
      if (notifyParent) onChanged?.();
    } catch (e) {
      setError(mutationError(e));
    }
  };

  useEffect(() => {
    setExpanded(false);
    void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const loadMoreOrders = async () => {
    if (!data || loadingMoreOrders) return;
    setLoadingMoreOrders(true);
    try {
      const res = await apiGet<{
        orders: UserDetailData['recentOrders'];
        total: number;
      }>(`/api/admin/users/${id}/orders?skip=${data.recentOrders.length}&take=10`);
      setData((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.recentOrders.map((o) => o.id));
        const nextOrders = res.orders.filter((o) => !existingIds.has(o.id));
        return {
          ...prev,
          user: {
            ...prev.user,
            _count: { ...prev.user._count, orders: res.total },
          },
          recentOrders: [...prev.recentOrders, ...nextOrders],
        };
      });
    } catch (e) {
      toast.error(mutationError(e));
    } finally {
      setLoadingMoreOrders(false);
    }
  };

  const saveNote = async (value: string | null) => {
    if (!data) return;
    setSavingNote(true);
    try {
      const res = await apiPatch<{
        user: { adminNote: string | null; adminNoteUpdatedAt: string | null };
      }>(`/api/admin/users/${id}`, { adminNote: value });
      setData((prev) =>
        prev
          ? {
              ...prev,
              user: {
                ...prev.user,
                adminNote: res.user.adminNote,
                adminNoteUpdatedAt: res.user.adminNoteUpdatedAt,
              },
            }
          : prev
      );
      setNoteInput(res.user.adminNote ?? '');
      toast.success(res.user.adminNote ? 'یادداشت خصوصی ذخیره شد' : 'یادداشت خصوصی پاک شد');
      onChanged?.();
    } catch (e) {
      toast.error(mutationError(e));
    } finally {
      setSavingNote(false);
    }
  };

  const toggleActive = async () => {
    if (!data) return;
    setBusy(true);
    try {
      await apiPatch(`/api/admin/users/${id}`, { isActive: !data.user.isActive });
      toast.success(data.user.isActive ? 'کاربر مسدود شد — نشست‌ها باطل شدند' : 'کاربر فعال شد');
      await load(true);
    } catch (e) {
      toast.error(mutationError(e));
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent dir="rtl" className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-right">خطا</DialogTitle>
          </DialogHeader>
          <p className="text-[12px] text-red-600">{error}</p>
        </DialogContent>
      </Dialog>
    );
  }

  if (!data) {
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent dir="rtl" className="max-w-lg">
          <DialogTitle className="sr-only">جزئیات کاربر</DialogTitle>
          <div className="shimmer h-64 rounded-2xl" aria-label="در حال بارگذاری" />
        </DialogContent>
      </Dialog>
    );
  }

  const resetUserPassword = async () => {
    if (newPassword.length < 6) {
      toast.error('رمز عبور جدید باید حداقل ۶ کاراکتر باشد');
      return;
    }
    setResettingPass(true);
    try {
      await apiPost(`/api/admin/users/${id}/reset-password`, { newPassword });
      setNewPassword('');
      setResetOpen(false);
      toast.success('رمز عبور جدید ثبت شد و همه نشست‌های کاربر باطل شدند');
    } catch (e) {
      toast.error(mutationError(e));
    } finally {
      setResettingPass(false);
    }
  };

  const { user, stats, recentOrders, addresses, reviews, orderNotes, partnerRequest } = data;
  const contactMessages = data.contactMessages ?? [];
  const displayName =
    [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
    user.fullName?.trim() ||
    'مشتری پارس';

  const savedNote = user.adminNote ?? '';
  const isNoteDirty = noteInput.trim() !== savedNote.trim();
  const messagesCount = orderNotes.length + contactMessages.length + (partnerRequest ? 1 : 0);
  const remainingOrders = Math.max(0, user._count.orders - recentOrders.length);
  const allUserOrdersHref = `/admin/orders?q=${encodeURIComponent(user.phone)}`;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        dir="rtl"
        className={cn(
          'max-h-[90vh] overflow-y-auto transition-all duration-200',
          expanded ? 'sm:max-w-4xl' : 'sm:max-w-lg'
        )}
      >
        <DialogHeader className="flex flex-row items-center justify-between gap-2 pl-7">
          <DialogTitle className="text-right">جزئیات کاربر</DialogTitle>
          <div className="flex items-center gap-1.5">
            <Link
              href={allUserOrdersHref}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand-50 px-2.5 text-[10.5px] font-black text-brand-700 transition-colors hover:bg-brand-100"
            >
              <ShoppingCart className="h-3 w-3" aria-hidden />
              سفارش‌ها
            </Link>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-cream-100 px-2.5 text-[10.5px] font-black text-ink-700 transition-colors hover:bg-cream-200"
              aria-label={expanded ? 'بازگشت به نمایش عادی' : 'نمایش بیشتر و گسترده‌تر'}
            >
              {expanded ? (
                <>
                  <Minimize2 className="h-3 w-3" aria-hidden />
                  حالت عادی
                </>
              ) : (
                <>
                  <Maximize2 className="h-3 w-3" aria-hidden />
                  نمایش بیشتر
                </>
              )}
            </button>
          </div>
        </DialogHeader>

        <div className={cn(expanded ? 'grid grid-cols-1 gap-4 md:grid-cols-12' : 'space-y-4')}>
          {/* ——— ستون راست (پروفایل، آمار، یادداشت خصوصی، مسدودسازی) ——— */}
          <div className={cn('space-y-4', expanded && 'md:col-span-5')}>

        {/* ——— پروفایل ——— */}
        <div className="flex items-center gap-3 rounded-2xl border border-cream-200 bg-cream-50/60 p-3">
          {user.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatarUrl}
              alt="آواتار"
              className="h-12 w-12 shrink-0 rounded-full border border-cream-200 bg-white object-cover"
            />
          ) : (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-cream-200 text-[14px] font-black text-ink-500">
              {displayName.charAt(0)}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-black text-ink-900">{displayName}</p>
            <p dir="ltr" className="text-right text-[11px] font-bold text-ink-500">
              {user.phone}
              {user.phoneVerifiedAt && (
                <span className="mr-1 text-brand-600" title="شماره احرازشده">
                  ✓
                </span>
              )}
            </p>
            {user.email && (
              <p dir="ltr" className="truncate text-right text-[10px] text-ink-400">
                {user.email}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <Pill tone={user.role === 'ADMIN' ? 'brand' : 'ink'}>
              {user.role === 'ADMIN' ? 'مدیر' : user.role === 'PARTNER' ? 'همکار' : 'مشتری'}
            </Pill>
            <Pill tone={user.isActive ? 'green' : 'red'}>
              {user.isActive ? 'فعال' : 'مسدود'}
            </Pill>
          </div>
        </div>

        {/* ——— یادداشت خصوصی مدیر (فقط قابل مشاهده برای مدیریت) ——— */}
        <div className="rounded-2xl border border-gold-200 bg-gold-50/70 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11.5px] font-black text-gold-900">
              <Lock className="h-3.5 w-3.5 text-gold-700" aria-hidden />
              یادداشت خصوصی مدیر
            </p>
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-bold text-gold-800">
              مشتری این متن را نمی‌بیند
            </span>
          </div>
          <textarea
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="مثلاً: مشتری وفادار، ترجیح بسته‌بندی وکیوم، پیگیری تماس بعدی..."
            className="mt-2 w-full resize-y rounded-xl border border-gold-200 bg-white px-3 py-2 text-[11.5px] leading-5 text-ink-900 placeholder:text-ink-300 focus:border-gold-400 focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[9.5px] text-gold-800/80">
              <span>{toFaDigits(noteInput.length)} / {toFaDigits(2000)}</span>
              {user.adminNoteUpdatedAt && (
                <span className="mr-2">
                  آخرین ویرایش: {formatJalaliDate(user.adminNoteUpdatedAt, { withTime: true })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {savedNote && (
                <button
                  type="button"
                  disabled={savingNote}
                  onClick={() => void saveNote(null)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-white px-2.5 text-[10.5px] font-bold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" aria-hidden />
                  حذف
                </button>
              )}
              <button
                type="button"
                disabled={savingNote || !isNoteDirty}
                onClick={() => void saveNote(noteInput.trim() || null)}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-gold-600 px-3 text-[10.5px] font-black text-white transition-colors hover:bg-gold-700 disabled:opacity-50"
              >
                {savingNote ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                ) : (
                  <Save className="h-3 w-3" aria-hidden />
                )}
                ذخیره یادداشت
              </button>
            </div>
          </div>
        </div>

        {/* ——— نوار آمار خرید ——— */}
        <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4 text-brand-700" aria-hidden />
              <p className="text-[11px] font-black text-brand-900">مجموع خرید</p>
            </div>
            <p className="text-[16px] font-black text-brand-800">
              {formatPrice(stats.totalSpentToman)} <span className="text-[10px] font-bold">تومان</span>
            </p>
          </div>
          <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
            <div className="rounded-xl bg-white px-1 py-1.5">
              <p className="text-[12px] font-black text-ink-800">{toFaDigits(stats.paidCount)}</p>
              <p className="text-[8.5px] text-ink-400">موفق</p>
            </div>
            <div className="rounded-xl bg-white px-1 py-1.5">
              <p className="text-[12px] font-black text-gold-800">{toFaDigits(stats.pendingCount)}</p>
              <p className="text-[8.5px] text-ink-400">در انتظار</p>
            </div>
            <div className="rounded-xl bg-white px-1 py-1.5">
              <p className="text-[12px] font-black text-red-600">{toFaDigits(stats.canceledCount)}</p>
              <p className="text-[8.5px] text-ink-400">لغوشده</p>
            </div>
            <div className="rounded-xl bg-white px-1 py-1.5">
              <p className="text-[12px] font-black text-ink-800">{toFaDigits(stats.totalCount)}</p>
              <p className="text-[8.5px] text-ink-400">کل</p>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between text-[9.5px] text-ink-400">
            <span className="flex items-center gap-1">
              <CalendarClock className="h-3 w-3" aria-hidden />
              عضویت {formatJalaliDate(user.createdAt)}
            </span>
            {stats.lastOrderAt && <span>آخرین سفارش: {formatJalaliDate(stats.lastOrderAt)}</span>}
          </div>
        </div>

        {/* ——— مسدودسازی سریع (در حالت عادی در انتهای دیالوگ و در حالت گسترده زیر آمار) ——— */}
        {expanded && user.role !== 'ADMIN' && (
          <button
            type="button"
            onClick={() => void toggleActive()}
            disabled={busy}
            className={cn(
              'flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-black transition-colors',
              user.isActive
                ? 'bg-red-50 text-red-600 hover:bg-red-100'
                : 'bg-brand-600 text-white hover:bg-brand-700',
              busy && 'opacity-60'
            )}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
            )}
            {user.isActive ? 'مسدودسازی کاربر (با ابطال نشست‌ها)' : 'فعال‌سازی کاربر'}
          </button>
        )}
          </div>

          {/* ——— ستون چپ (سفارش‌ها، سوابق نظرات/پیام‌ها، آدرس‌ها) ——— */}
          <div className={cn('space-y-4', expanded && 'md:col-span-7')}>
        {/* ——— سفارش‌های اخیر (در حالت گسترده در بالای ستون سفارش‌ها نمایش داده می‌شود) ——— */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11.5px] font-black text-ink-800">
              <ShoppingCart className="h-3.5 w-3.5 text-brand-600" aria-hidden />
              سفارش‌های کاربر
              <span className="text-[9.5px] font-bold text-ink-300">
                ({toFaDigits(recentOrders.length)} از {toFaDigits(user._count.orders)})
              </span>
            </p>
            {user._count.orders > 0 && (
              <Link
                href={allUserOrdersHref}
                className="text-[10.5px] font-black text-brand-600 hover:underline"
              >
                مشاهده همه در صفحه سفارش‌ها ›
              </Link>
            )}
          </div>
          {recentOrders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-cream-300 bg-white px-3 py-3 text-center text-[10.5px] text-ink-300">
              این کاربر هنوز سفارشی ثبت نکرده است
            </p>
          ) : (
            <div className="space-y-1.5">
              {recentOrders.map((o) => (
                <Link
                  key={o.id}
                  href={`/admin/orders/${o.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-cream-200 bg-white px-2.5 py-2 transition-colors hover:border-brand-300 hover:bg-cream-50/60"
                >
                  <div className="min-w-0">
                    <p dir="ltr" className="text-right font-mono text-[10.5px] font-black text-ink-800">
                      {o.code}
                    </p>
                    <p className="text-[9px] text-ink-400">
                      {formatJalaliDate(o.createdAt)} — {toFaDigits(o._count.items)} قلم
                      {o.paymentMethod && (
                        <span className="mr-1">
                          — {PAYMENT_LABELS[o.paymentStatus] ?? o.paymentStatus}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-[11px] font-black text-ink-800">{formatPrice(o.totalToman)}</span>
                    <Pill tone={ORDER_STATUS_TONES[o.status] ?? 'ink'}>
                      {ORDER_STATUS_LABELS[o.status] ?? o.status}
                    </Pill>
                  </div>
                </Link>
              ))}
              {remainingOrders > 0 && (
                <button
                  type="button"
                  onClick={() => void loadMoreOrders()}
                  disabled={loadingMoreOrders}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand-200 bg-brand-50/50 text-[11px] font-black text-brand-700 transition-colors hover:bg-brand-50 disabled:opacity-60"
                >
                  {loadingMoreOrders ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                  )}
                  نمایش بیشتر ({toFaDigits(remainingOrders)} سفارش باقی‌مانده)
                </button>
              )}
            </div>
          )}
        </div>

        {/* ——— سوابق نظرات و پیام‌های کاربر ——— */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11.5px] font-black text-ink-800">
              <MessageSquareText className="h-3.5 w-3.5 text-brand-600" aria-hidden />
              سابقه نظرات و پیام‌ها
            </p>
            <div className="flex rounded-xl bg-cream-100 p-0.5 text-[10px] font-black">
              <button
                type="button"
                onClick={() => setHistoryTab('reviews')}
                className={cn(
                  'rounded-lg px-2.5 py-1 transition-colors',
                  historyTab === 'reviews'
                    ? 'bg-white text-brand-800 shadow-sm'
                    : 'text-ink-500 hover:text-ink-700'
                )}
              >
                نظرات ({toFaDigits(user._count.reviews)})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('messages')}
                className={cn(
                  'rounded-lg px-2.5 py-1 transition-colors',
                  historyTab === 'messages'
                    ? 'bg-white text-brand-800 shadow-sm'
                    : 'text-ink-500 hover:text-ink-700'
                )}
              >
                پیام‌ها ({toFaDigits(messagesCount)})
              </button>
            </div>
          </div>

          {historyTab === 'reviews' ? (
            reviews.length === 0 ? (
              <p className="rounded-xl border border-dashed border-cream-300 bg-white px-3 py-3 text-center text-[10.5px] text-ink-300">
                این کاربر هنوز نظری ثبت نکرده است
              </p>
            ) : (
              <div className="space-y-2">
                {reviews.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-cream-200 bg-white p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/p/${r.product.slug}`}
                          target="_blank"
                          className="inline-flex items-center gap-1 text-[11px] font-black text-brand-800 hover:underline"
                        >
                          <span className="truncate">{r.product.title}</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden />
                        </Link>
                        <div className="mt-0.5 flex items-center gap-1">
                          {Array.from({ length: 5 }).map((_, idx) => (
                            <Star
                              key={idx}
                              className={cn(
                                'h-3 w-3',
                                idx < r.rating
                                  ? 'fill-gold-500 text-gold-500'
                                  : 'text-cream-300'
                              )}
                              aria-hidden
                            />
                          ))}
                          <span className="mr-1 text-[9.5px] text-ink-400">
                            {formatJalaliDate(r.createdAt)}
                          </span>
                        </div>
                      </div>
                      <Pill tone={r.isApproved ? 'green' : 'gold'}>
                        {r.isApproved ? 'تأییدشده' : 'در انتظار'}
                      </Pill>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-5 text-ink-700">
                      {r.comment?.trim() || 'بدون متن (فقط امتیاز)'}
                    </p>
                    {r.adminReply && (
                      <div className="mt-2 rounded-lg bg-brand-50/70 px-2.5 py-1.5 text-[10.5px] leading-5 text-brand-900">
                        <span className="font-black">پاسخ فروشگاه: </span>
                        {r.adminReply}
                      </div>
                    )}
                    <div className="mt-1.5 text-left">
                      <Link
                        href={`/admin/reviews?reviewId=${encodeURIComponent(r.id)}`}
                        className="text-[10px] font-bold text-brand-600 hover:underline"
                      >
                        مدیریت / پاسخ در بخش نظرات ›
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : messagesCount === 0 ? (
            <p className="rounded-xl border border-dashed border-cream-300 bg-white px-3 py-3 text-center text-[10.5px] text-ink-300">
              پیامی در سفارش‌ها یا درخواست همکاری ثبت نشده است
            </p>
          ) : (
            <div className="space-y-2">
              {partnerRequest && (
                <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1 text-[11px] font-black text-brand-900">
                      <Briefcase className="h-3 w-3 text-brand-700" aria-hidden />
                      درخواست همکاری — {partnerRequest.businessName}
                    </p>
                    <Pill tone={PARTNER_STATUS_TONES[partnerRequest.status] ?? 'ink'}>
                      {PARTNER_STATUS_LABELS[partnerRequest.status] ?? partnerRequest.status}
                    </Pill>
                  </div>
                  <p className="mt-1 text-[11px] leading-5 text-ink-700">
                    {partnerRequest.message?.trim() || 'بدون توضیح تکمیلی'}
                  </p>
                  {partnerRequest.reviewNote && (
                    <p className="mt-1.5 rounded-lg bg-white/80 px-2 py-1 text-[10px] text-ink-600">
                      <span className="font-black">یادداشت بررسی: </span>
                      {partnerRequest.reviewNote}
                    </p>
                  )}
                  <p className="mt-1 text-[9.5px] text-ink-400">
                    ثبت: {formatJalaliDate(partnerRequest.createdAt)}
                  </p>
                </div>
              )}
              {contactMessages.map((cm) => (
                <div key={cm.id} className="rounded-xl border border-brand-200 bg-brand-50/30 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href="/admin/messages"
                      className="text-[11px] font-black text-brand-900 hover:underline"
                    >
                      پیام تماس: {cm.subject}
                    </Link>
                    <span className="text-[9.5px] text-ink-400">{formatJalaliDate(cm.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-5 text-ink-700">{cm.message}</p>
                  {cm.adminReply && (
                    <p className="mt-1 rounded-lg bg-white px-2 py-1 text-[10px] text-brand-900">
                      <span className="font-black">پاسخ مدیریت: </span>
                      {cm.adminReply}
                    </p>
                  )}
                </div>
              ))}
              {orderNotes.map((o) => (
                <div key={o.id} className="rounded-xl border border-cream-200 bg-white p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/admin/orders/${o.id}`}
                      dir="ltr"
                      className="font-mono text-[10.5px] font-black text-brand-800 hover:underline"
                    >
                      {o.code}
                    </Link>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9.5px] text-ink-400">
                        {formatJalaliDate(o.createdAt)}
                      </span>
                      <Pill tone={ORDER_STATUS_TONES[o.status] ?? 'ink'}>
                        {ORDER_STATUS_LABELS[o.status] ?? o.status}
                      </Pill>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-5 text-ink-700">
                    <span className="font-black text-ink-900">پیام مشتری: </span>
                    {o.customerNote}
                  </p>
                  {o.adminNote && (
                    <p className="mt-1 rounded-lg bg-gold-50 px-2 py-1 text-[10px] text-gold-900">
                      <span className="font-black">یادداشت مدیر روی سفارش: </span>
                      {o.adminNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ——— آدرس‌ها ——— */}
        {addresses.length > 0 && (
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-black text-ink-800">
              <MapPin className="h-3.5 w-3.5 text-brand-600" aria-hidden />
              آدرس‌ها ({toFaDigits(addresses.length)})
            </p>
            <div className="space-y-1.5">
              {addresses.map((a) => (
                <div key={a.id} className="rounded-xl border border-cream-200 bg-white px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-black text-ink-800">{a.title}</p>
                    {a.isDefault && <Pill tone="green">پیش‌فرض</Pill>}
                  </div>
                  <p className="mt-0.5 text-[10px] leading-4 text-ink-500">
                    {a.province} / {a.city} — {a.fullAddress}
                  </p>
                  <p dir="ltr" className="text-right text-[9px] text-ink-400">
                    {a.receiverName} — {a.receiverPhone}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
          </div>
        </div>

        {/* ——— بازنشانی رمز عبور و مسدودسازی سریع ——— */}
        {user.role !== 'ADMIN' && (
          <div className="space-y-2 border-t border-cream-100 pt-3">
            {resetOpen ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-cream-200 bg-cream-50 p-2.5">
                <input
                  type="text"
                  dir="ltr"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="رمز عبور جدید (حداقل ۶ کاراکتر)"
                  className="h-8 min-w-40 flex-1 rounded-lg border border-cream-200 bg-white px-2.5 text-[11.5px] text-ink-900 focus:border-brand-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={resettingPass || newPassword.length < 6}
                  onClick={() => void resetUserPassword()}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand-600 px-3 text-[10.5px] font-black text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {resettingPass && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
                  ثبت رمز
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetOpen(false);
                    setNewPassword('');
                  }}
                  className="h-8 rounded-lg bg-white px-2.5 text-[10.5px] font-bold text-ink-600 hover:bg-cream-100"
                >
                  انصراف
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-cream-200 bg-cream-50 text-[11.5px] font-black text-ink-700 transition-colors hover:bg-cream-100"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden />
                تنظیم مجدد رمز عبور کاربر
              </button>
            )}

            {!expanded && (
              <button
                type="button"
                onClick={() => void toggleActive()}
                disabled={busy}
                className={cn(
                  'flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-black transition-colors',
                  user.isActive
                    ? 'bg-red-50 text-red-600 hover:bg-red-100'
                    : 'bg-brand-600 text-white hover:bg-brand-700',
                  busy && 'opacity-60'
                )}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
                )}
                {user.isActive ? 'مسدودسازی کاربر (با ابطال نشست‌ها)' : 'فعال‌سازی کاربر'}
              </button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
