'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { apiPost, ApiClientError } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function ContactForm() {
  const user = useAuthStore((s) => s.user);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (user) {
      if (!name && user.fullName) setName(user.fullName);
      if (!phone && user.phone) setPhone(user.phone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiPost('/api/contact', {
        name: name.trim(),
        phone: phone.trim(),
        subject: subject.trim(),
        message: message.trim(),
      });
      setSent(true);
      setSubject('');
      setMessage('');
      toast.success('پیام شما با موفقیت ثبت شد');
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'ثبت پیام ناموفق بود — دوباره تلاش کنید'
      );
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div className="rounded-3xl border border-brand-200 bg-brand-50/70 p-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-brand-600" aria-hidden />
        <h2 className="mt-3 text-base font-black text-brand-900">پیام شما دریافت شد</h2>
        <p className="mt-1.5 text-[12.5px] leading-6 text-brand-800/90">
          تیم پشتیبانی فروشگاه پارس در کوتاه‌ترین زمان با شماره تماس شما ارتباط می‌گیرد.
        </p>
        <button
          type="button"
          onClick={() => setSent(false)}
          className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-brand-600 px-5 text-[12px] font-black text-white transition-colors hover:bg-brand-700"
        >
          ارسال پیام جدید
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-3xl border border-cream-200 bg-white p-5 shadow-card"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="contact-name" className="text-[12px] font-bold text-ink-700">
            نام و نام خانوادگی
          </Label>
          <Input
            id="contact-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
            maxLength={80}
            placeholder="مثلاً: علی رضایی"
            className="h-11 rounded-xl border-cream-200 bg-cream-50/60 text-[13px]"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contact-phone" className="text-[12px] font-bold text-ink-700">
            شماره موبایل
          </Label>
          <Input
            id="contact-phone"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            placeholder="09123456789"
            inputMode="tel"
            className="h-11 rounded-xl border-cream-200 bg-cream-50/60 text-right text-[13px]"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="contact-subject" className="text-[12px] font-bold text-ink-700">
          موضوع پیام
        </Label>
        <Input
          id="contact-subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          required
          minLength={2}
          maxLength={120}
          placeholder="پیگیری سفارش، مشاوره خرید عمده، انتقاد یا پیشنهاد..."
          className="h-11 rounded-xl border-cream-200 bg-cream-50/60 text-[13px]"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="contact-message" className="text-[12px] font-bold text-ink-700">
          متن پیام
        </Label>
        <Textarea
          id="contact-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
          minLength={10}
          maxLength={3000}
          rows={5}
          placeholder="پیام خود را با جزئیات بنویسید تا سریع‌تر راهنمایی‌تان کنیم..."
          className="resize-y rounded-xl border-cream-200 bg-cream-50/60 text-[13px] leading-6"
        />
      </div>

      <button
        type="submit"
        disabled={busy}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 text-[13px] font-black text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
        ارسال پیام به پشتیبانی
      </button>
    </form>
  );
}
