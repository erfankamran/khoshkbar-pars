import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { ChevronLeft, MessageSquareHeart, PhoneCall } from 'lucide-react';
import { db } from '@/lib/db';
import { absoluteUrl, baseUrlFromHeaders } from '@/lib/site';
import { ContactForm } from '@/components/contact/ContactForm';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const base = baseUrlFromHeaders(await headers());
  return {
    title: 'تماس با ما و پشتیبانی | فروشگاه پارس',
    description: 'ارسال پیام به پشتیبانی فروشگاه پارس، پیگیری سفارش و مشاوره خرید عمده خشکبار و آجیل تازه.',
    alternates: { canonical: absoluteUrl(base, '/contact') },
  };
}

export default async function ContactPage() {
  const phones = await db.contactNumber.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
    select: { id: true, label: true, phone: true },
  });

  return (
    <main dir="rtl" className="mx-auto min-h-screen max-w-2xl bg-cream-50 px-4 pb-12 pt-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-[12px] font-bold text-brand-700 transition-colors hover:text-brand-800"
      >
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
        بازگشت به فروشگاه پارس
      </Link>

      <header className="mt-4 rounded-3xl border border-cream-200 bg-white p-5 shadow-card">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <MessageSquareHeart className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mt-3 text-xl font-black text-ink-900">تماس با ما و پشتیبانی</h1>
        <p className="mt-1.5 text-[13px] leading-7 text-ink-500">
          هر سؤال، پیشنهاد یا درخواست پیگیری سفارش دارید، پیام خود را ارسال کنید تا مستقیم در پنل
          مدیریت بررسی و با شما تماس گرفته شود.
        </p>
      </header>

      <section className="mt-4">
        <ContactForm />
      </section>

      {phones.length > 0 && (
        <section className="mt-4 rounded-3xl border border-cream-200 bg-white p-4 shadow-card">
          <p className="mb-2.5 flex items-center gap-1.5 text-[12.5px] font-black text-ink-800">
            <PhoneCall className="h-4 w-4 text-brand-600" aria-hidden />
            شماره‌های تماس مستقیم
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {phones.map((p) => (
              <a
                key={p.id}
                href={`tel:${p.phone}`}
                className="flex items-center justify-between rounded-2xl border border-cream-200 bg-cream-50/70 px-3 py-2.5 transition-colors hover:border-brand-300"
              >
                <span className="text-[11.5px] font-bold text-ink-700">{p.label}</span>
                <span dir="ltr" className="font-mono text-[12px] font-black text-brand-700">
                  {p.phone}
                </span>
              </a>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
