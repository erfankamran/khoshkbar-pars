import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { handleError } from '@/server/lib/api';
import { requireAdmin } from '@/server/lib/rbac';
import { buildCsvResponse } from '@/server/lib/csv';
import { formatJalaliDate } from '@/lib/jalali';
import type { Prisma } from '@prisma/client';

export const dynamic = 'force-dynamic';

const STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: 'در انتظار پرداخت',
  PAID: 'پرداخت‌شده',
  PROCESSING: 'در حال آماده‌سازی',
  SHIPPED: 'ارسال‌شده',
  DELIVERED: 'تحویل‌شده',
  CANCELED: 'لغو شده',
};

const PAYMENT_LABELS: Record<string, string> = {
  UNPAID: 'پرداخت‌نشده',
  PAID: 'پرداخت‌شده',
  FAILED: 'ناموفق',
  REFUNDED: 'بازگشت‌داده‌شده',
};

/** GET /api/admin/orders/export — خروجی CSV/Excel سفارش‌ها (فقط مدیر) */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const status = req.nextUrl.searchParams.get('status') ?? 'all';
    const q = (req.nextUrl.searchParams.get('q') ?? '').trim();

    const where: Prisma.OrderWhereInput = {
      AND: [
        status !== 'all' ? { status } : {},
        q
          ? {
              OR: [
                { code: { contains: q } },
                { user: { phone: { contains: q } } },
              ],
            }
          : {},
      ],
    };

    const orders = await db.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 2000,
      select: {
        code: true,
        status: true,
        paymentStatus: true,
        paymentMethod: true,
        subtotalToman: true,
        discountToman: true,
        deliveryToman: true,
        totalToman: true,
        trackingCode: true,
        customerNote: true,
        addressSnapshot: true,
        createdAt: true,
        user: { select: { fullName: true, phone: true } },
        _count: { select: { items: true } },
      },
    });

    const headers = [
      'کد سفارش',
      'نام مشتری',
      'شماره تماس',
      'وضعیت',
      'وضعیت پرداخت',
      'روش پرداخت',
      'تعداد اقلام',
      'جمع اقلام (تومان)',
      'تخفیف (تومان)',
      'ارسال (تومان)',
      'مبلغ نهایی (تومان)',
      'استان',
      'شهر',
      'کد رهگیری',
      'یادداشت مشتری',
      'تاریخ ثبت',
    ];

    const rows = orders.map((o) => {
      let province = '';
      let city = '';
      try {
        const snap = JSON.parse(o.addressSnapshot ?? '{}') as { province?: string; city?: string };
        province = snap.province ?? '';
        city = snap.city ?? '';
      } catch {
        // ignore invalid snapshot
      }
      return [
        o.code,
        o.user.fullName ?? 'مشتری پارس',
        o.user.phone,
        STATUS_LABELS[o.status] ?? o.status,
        PAYMENT_LABELS[o.paymentStatus] ?? o.paymentStatus,
        o.paymentMethod ?? '',
        o._count.items,
        o.subtotalToman,
        o.discountToman,
        o.deliveryToman,
        o.totalToman,
        province,
        city,
        o.trackingCode ?? '',
        o.customerNote ?? '',
        formatJalaliDate(o.createdAt, { withTime: true }),
      ];
    });

    return buildCsvResponse('pars-orders.csv', headers, rows);
  } catch (e) {
    return handleError(e);
  }
}
