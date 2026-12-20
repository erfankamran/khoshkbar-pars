'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Loader2, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { AdminShell } from '@/components/admin/AdminShell';
import { EmptyState, PageHeader, Pill, Toolbar, mutationError } from '@/components/admin/kit';
import { useApi } from '@/hooks/use-api';
import { apiGet } from '@/lib/api-client';
import { toFaDigits } from '@/lib/fa';
import { formatJalaliDate } from '@/lib/jalali';
import { Input } from '@/components/ui/input';

interface SecurityLogRow {
  id: string;
  event: string;
  userId: string | null;
  phone: string | null;
  ip: string | null;
  meta: string | null;
  createdAt: string;
}

interface SecurityLogsResp {
  logs: SecurityLogRow[];
  total: number;
  events: Array<{ event: string; count: number }>;
}

const EVENT_LABELS: Record<string, string> = {
  LOGIN: 'ورود موفق',
  PASSWORD_LOGIN_FAIL: 'ورود ناموفق',
  PASSWORD_CHANGE: 'تغییر رمز عبور',
  USER_PASSWORD_RESET: 'بازنشانی رمز توسط مدیر',
  USER_UPDATE: 'ویرایش کاربر توسط مدیر',
  FORBIDDEN: 'تلاش دسترسی غیرمجاز',
  CONTACT_SUBMIT: 'ارسال پیام تماس',
  CONTACT_MESSAGE_UPDATE: 'به‌روزرسانی پیام مشتری',
  CONTACT_MESSAGE_DELETE: 'حذف پیام مشتری',
  ADMIN_SETUP: 'تنظیم اولیه رمز مدیر',
};

function eventTone(ev: string): 'red' | 'gold' | 'green' | 'ink' {
  if (ev.includes('FAIL') || ev === 'FORBIDDEN' || ev.includes('DELETE')) return 'red';
  if (ev.includes('RESET') || ev.includes('RATE_LIMIT')) return 'gold';
  if (ev === 'LOGIN' || ev === 'PASSWORD_CHANGE' || ev === 'ADMIN_SETUP') return 'green';
  return 'ink';
}

export default function AdminSecurityPage() {
  return (
    <AdminShell>
      <SecurityContent />
    </AdminShell>
  );
}

function SecurityContent() {
  const [event, setEvent] = useState('all');
  const [q, setQ] = useState('');
  const [extra, setExtra] = useState<SecurityLogRow[]>([]);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    setExtra([]);
    setPage(1);
  }, [event, q]);

  const { data, loading, error, reload } = useApi<SecurityLogsResp>(
    `/api/admin/security-logs?page=1&pageSize=30&event=${encodeURIComponent(event)}&q=${encodeURIComponent(q)}`
  );

  const allLogs = [...(data?.logs ?? []), ...extra];
  const remaining = Math.max(0, (data?.total ?? 0) - allLogs.length);

  const loadMore = async () => {
    if (loadingMore || remaining <= 0) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await apiGet<SecurityLogsResp>(
        `/api/admin/security-logs?page=${nextPage}&pageSize=30&event=${encodeURIComponent(event)}&q=${encodeURIComponent(q)}`
      );
      setPage(nextPage);
      setExtra((prev) => {
        const seen = new Set([...(data?.logs ?? []).map((l) => l.id), ...prev.map((l) => l.id)]);
        return [...prev, ...res.logs.filter((l) => !seen.has(l.id))];
      });
    } catch (e) {
      toast.error(mutationError(e));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="لاگ امنیتی"
        desc="مشاهده ورودهای ناموفق، تغییر رمزها، تلاش‌های غیرمجاز و فعالیت‌های مدیریتی"
        action={
          <button
            type="button"
            onClick={reload}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-cream-100 text-ink-500 hover:bg-cream-200"
            aria-label="بازخوانی"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          </button>
        }
      />

      <Toolbar>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setEvent('all')}
            className={`h-8 rounded-full px-3 text-[11px] font-black ${
              event === 'all' ? 'bg-brand-600 text-white' : 'bg-cream-100 text-ink-500 hover:bg-cream-200'
            }`}
          >
            همه
          </button>
          {(data?.events ?? []).slice(0, 8).map((ev) => (
            <button
              key={ev.event}
              type="button"
              onClick={() => setEvent(ev.event)}
              className={`h-8 rounded-full px-3 text-[11px] font-black ${
                event === ev.event ? 'bg-brand-600 text-white' : 'bg-cream-100 text-ink-500 hover:bg-cream-200'
              }`}
            >
              {EVENT_LABELS[ev.event] ?? ev.event} ({toFaDigits(ev.count)})
            </button>
          ))}
        </div>
        <div className="relative min-w-52 flex-1">
          <Search className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-300" aria-hidden />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو بر اساس شماره، IP یا نام رویداد…"
            className="h-9 border-0 bg-cream-50 pr-9 text-[12px]"
          />
        </div>
      </Toolbar>

      {loading ? (
        <div className="shimmer h-80 rounded-3xl" aria-label="در حال بارگذاری" />
      ) : error || !data ? (
        <EmptyState icon={ShieldCheck} title="دریافت لاگ‌های امنیتی ناموفق بود" hint={error ?? undefined} />
      ) : allLogs.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="رویدادی یافت نشد" />
      ) : (
        <div className="overflow-hidden rounded-3xl border border-cream-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-right">
              <thead>
                <tr className="border-b border-cream-200 bg-cream-50/70 text-[10.5px] text-ink-400">
                  <th className="px-4 py-3 font-bold">رویداد</th>
                  <th className="px-3 py-3 font-bold">شماره تماس</th>
                  <th className="px-3 py-3 font-bold">آی‌پی</th>
                  <th className="px-3 py-3 font-bold">جزئیات</th>
                  <th className="px-3 py-3 font-bold">زمان</th>
                </tr>
              </thead>
              <tbody className="text-[11.5px]">
                {allLogs.map((l) => (
                  <tr key={l.id} className="border-b border-cream-100 last:border-0">
                    <td className="px-4 py-2.5">
                      <Pill tone={eventTone(l.event)}>{EVENT_LABELS[l.event] ?? l.event}</Pill>
                    </td>
                    <td dir="ltr" className="px-3 py-2.5 text-right font-mono text-[11px] text-ink-700">
                      {l.phone ?? '—'}
                    </td>
                    <td dir="ltr" className="px-3 py-2.5 text-right font-mono text-[10.5px] text-ink-500">
                      {l.ip ?? '—'}
                    </td>
                    <td dir="ltr" className="max-w-xs truncate px-3 py-2.5 text-right font-mono text-[10px] text-ink-400" title={l.meta ?? ''}>
                      {l.meta ?? '—'}
                    </td>
                    <td className="px-3 py-2.5 text-[10.5px] text-ink-400">
                      {formatJalaliDate(l.createdAt, { withTime: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {remaining > 0 && (
            <div className="flex justify-center border-t border-cream-100 p-3">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-50 px-4 text-[11px] font-black text-brand-700 hover:bg-brand-100 disabled:opacity-60"
              >
                {loadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
                نمایش بیشتر ({toFaDigits(remaining)} رویداد باقی‌مانده)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
