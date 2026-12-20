'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  Inbox,
  Loader2,
  RefreshCw,
  Reply,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { AdminShell } from '@/components/admin/AdminShell';
import { UserDetailDialog } from '@/components/admin/UserDetailDialog';
import { EmptyState, PageHeader, Pill, Toolbar, mutationError } from '@/components/admin/kit';
import { useApi } from '@/hooks/use-api';
import { apiDelete, apiGet, apiPatch } from '@/lib/api-client';
import { toFaDigits } from '@/lib/fa';
import { formatJalaliDate } from '@/lib/jalali';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

interface MessageRow {
  id: string;
  userId: string | null;
  name: string;
  phone: string;
  subject: string;
  message: string;
  status: string;
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
  user: { id: string; fullName: string | null; phone: string } | null;
}

interface MessagesResp {
  messages: MessageRow[];
  total: number;
  counts: Record<string, number>;
}

const STATUS_TABS = [
  { key: 'all', label: 'همه' },
  { key: 'NEW', label: 'جدید' },
  { key: 'READ', label: 'خوانده‌شده' },
  { key: 'REPLIED', label: 'پاسخ‌داده‌شده' },
  { key: 'CLOSED', label: 'بسته‌شده' },
];

const STATUS_LABELS: Record<string, string> = {
  NEW: 'جدید',
  READ: 'خوانده‌شده',
  REPLIED: 'پاسخ‌داده‌شده',
  CLOSED: 'بسته‌شده',
};

const STATUS_TONES: Record<string, 'gold' | 'ink' | 'green' | 'red'> = {
  NEW: 'gold',
  READ: 'ink',
  REPLIED: 'green',
  CLOSED: 'ink',
};

export default function AdminMessagesPage() {
  return (
    <AdminShell>
      <MessagesContent />
    </AdminShell>
  );
}

function MessagesContent() {
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [extra, setExtra] = useState<MessageRow[]>([]);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setExtra([]);
    setPage(1);
  }, [status, q]);

  const { data, loading, error, reload } = useApi<MessagesResp>(
    `/api/admin/messages?page=1&pageSize=20&status=${status}&q=${encodeURIComponent(q)}`
  );

  const allMessages = [...(data?.messages ?? []), ...extra];
  const remaining = Math.max(0, (data?.total ?? 0) - allMessages.length);

  const loadMore = async () => {
    if (loadingMore || remaining <= 0) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await apiGet<MessagesResp>(
        `/api/admin/messages?page=${nextPage}&pageSize=20&status=${status}&q=${encodeURIComponent(q)}`
      );
      setPage(nextPage);
      setExtra((prev) => {
        const seen = new Set([...(data?.messages ?? []).map((m) => m.id), ...prev.map((m) => m.id)]);
        return [...prev, ...res.messages.filter((m) => !seen.has(m.id))];
      });
    } catch (e) {
      toast.error(mutationError(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const updateMsg = async (id: string, body: { status?: string; adminReply?: string | null }, successText: string) => {
    setBusyId(id);
    try {
      await apiPatch(`/api/admin/messages/${id}`, body);
      toast.success(successText);
      setReplyOpenId(null);
      setReplyDraft('');
      setExtra([]);
      setPage(1);
      reload();
    } catch (e) {
      toast.error(mutationError(e));
    } finally {
      setBusyId(null);
    }
  };

  const deleteMsg = async (id: string) => {
    setBusyId(id);
    try {
      await apiDelete(`/api/admin/messages/${id}`);
      toast.success('پیام حذف شد');
      setExtra([]);
      setPage(1);
      reload();
    } catch (e) {
      toast.error(mutationError(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="پیام‌های مشتریان"
        desc="صندوق پیام‌های فرم تماس با ما، بررسی و ثبت یادداشت پاسخ"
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

      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {STATUS_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setStatus(t.key)}
            className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[11px] font-black transition-colors ${
              status === t.key
                ? 'bg-brand-600 text-white'
                : 'bg-white text-ink-500 ring-1 ring-cream-200 hover:bg-cream-50'
            }`}
          >
            {t.label}
            <span className={status === t.key ? 'text-brand-100' : 'text-ink-300'}>
              {toFaDigits(data?.counts?.[t.key] ?? 0)}
            </span>
          </button>
        ))}
      </div>

      <Toolbar>
        <div className="relative min-w-52 flex-1">
          <Search className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-300" aria-hidden />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو در نام، شماره، موضوع یا متن پیام…"
            className="h-9 border-0 bg-cream-50 pr-9 text-[12px]"
          />
        </div>
      </Toolbar>

      {loading ? (
        <div className="shimmer h-80 rounded-3xl" aria-label="در حال بارگذاری" />
      ) : error || !data ? (
        <EmptyState icon={Inbox} title="دریافت پیام‌ها ناموفق بود" hint={error ?? undefined} />
      ) : allMessages.length === 0 ? (
        <EmptyState icon={Inbox} title="پیامی در این فیلتر وجود ندارد" />
      ) : (
        <div className="space-y-3">
          {allMessages.map((m) => (
            <div key={m.id} className="rounded-3xl border border-cream-200 bg-white p-4 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[13px] font-black text-ink-900">{m.subject}</h2>
                    <Pill tone={STATUS_TONES[m.status] ?? 'ink'}>
                      {STATUS_LABELS[m.status] ?? m.status}
                    </Pill>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-500">
                    <span className="font-bold text-ink-800">{m.name}</span>
                    <a dir="ltr" href={`tel:${m.phone}`} className="font-mono text-brand-700 hover:underline">
                      {m.phone}
                    </a>
                    <span className="text-ink-300">·</span>
                    <span>{formatJalaliDate(m.createdAt, { withTime: true })}</span>
                    {m.userId && (
                      <button
                        type="button"
                        onClick={() => setDetailUserId(m.userId)}
                        className="inline-flex items-center gap-1 rounded-full bg-cream-100 px-2 py-0.5 text-[10px] font-bold text-ink-700 hover:bg-cream-200"
                      >
                        <User className="h-2.5 w-2.5" aria-hidden />
                        مشاهده پرونده کاربر
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {m.status === 'NEW' && (
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => void updateMsg(m.id, { status: 'READ' }, 'به‌عنوان خوانده‌شده علامت خورد')}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-cream-100 px-2.5 text-[10.5px] font-bold text-ink-700 hover:bg-cream-200"
                    >
                      <Check className="h-3 w-3" aria-hidden />
                      خوانده شد
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (replyOpenId === m.id) {
                        setReplyOpenId(null);
                      } else {
                        setReplyOpenId(m.id);
                        setReplyDraft(m.adminReply ?? '');
                      }
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand-50 px-2.5 text-[10.5px] font-black text-brand-700 hover:bg-brand-100"
                  >
                    <Reply className="h-3 w-3" aria-hidden />
                    {m.adminReply ? 'ویرایش پاسخ' : 'ثبت پاسخ'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void deleteMsg(m.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                    aria-label="حذف پیام"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              </div>

              <p className="mt-3 whitespace-pre-line rounded-2xl bg-cream-50 px-3.5 py-2.5 text-[12px] leading-6 text-ink-800">
                {m.message}
              </p>

              {m.adminReply && replyOpenId !== m.id && (
                <div className="mt-2.5 rounded-2xl border border-brand-200 bg-brand-50/50 px-3.5 py-2.5 text-[11.5px] leading-6 text-brand-900">
                  <div className="flex items-center justify-between text-[10px] font-bold text-brand-700">
                    <span>پاسخ ثبت‌شده مدیریت</span>
                    {m.repliedAt && <span>{formatJalaliDate(m.repliedAt, { withTime: true })}</span>}
                  </div>
                  <p className="mt-1 whitespace-pre-line">{m.adminReply}</p>
                </div>
              )}

              {replyOpenId === m.id && (
                <div className="mt-3 space-y-2 rounded-2xl border border-brand-200 bg-brand-50/30 p-3">
                  <Textarea
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    rows={3}
                    maxLength={3000}
                    placeholder="متن پاسخ یا نتیجه تماس تلفنی با مشتری را ثبت کنید..."
                    className="bg-white text-[12px]"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReplyOpenId(null)}
                      className="h-8 rounded-lg bg-white px-3 text-[11px] font-bold text-ink-600 hover:bg-cream-100"
                    >
                      انصراف
                    </button>
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() =>
                        void updateMsg(
                          m.id,
                          { status: 'REPLIED', adminReply: replyDraft.trim() || null },
                          'پاسخ ذخیره شد'
                        )
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand-600 px-3.5 text-[11px] font-black text-white hover:bg-brand-700 disabled:opacity-60"
                    >
                      {busyId === m.id && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
                      ذخیره پاسخ
                    </button>
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() =>
                        void updateMsg(
                          m.id,
                          { status: 'CLOSED', adminReply: replyDraft.trim() || m.adminReply || null },
                          'پیام بسته شد'
                        )
                      }
                      className="h-8 rounded-lg bg-ink-800 px-3 text-[11px] font-bold text-white hover:bg-ink-900 disabled:opacity-60"
                    >
                      بستن گفتگو
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {remaining > 0 && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="inline-flex h-10 items-center gap-1.5 rounded-2xl border border-brand-200 bg-brand-50 px-5 text-[12px] font-black text-brand-700 hover:bg-brand-100 disabled:opacity-60"
              >
                {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
                نمایش بیشتر ({toFaDigits(remaining)} پیام باقی‌مانده)
              </button>
            </div>
          )}
        </div>
      )}

      {detailUserId && <UserDetailDialog id={detailUserId} onClose={() => setDetailUserId(null)} onChanged={reload} />}
    </div>
  );
}
