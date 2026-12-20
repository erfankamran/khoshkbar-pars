import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { handleError } from '@/server/lib/api';
import { requireAdmin } from '@/server/lib/rbac';
import { buildCsvResponse } from '@/server/lib/csv';
import { formatJalaliDate } from '@/lib/jalali';
import type { Prisma } from '@prisma/client';

export const dynamic = 'force-dynamic';

const ROLE_LABELS: Record<string, string> = {
  USER: 'مشتری',
  PARTNER: 'همکار عمده',
  ADMIN: 'مدیر',
};

/** GET /api/admin/users/export — خروجی CSV/Excel کاربران (فقط مدیر) */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const filter = req.nextUrl.searchParams.get('filter') ?? 'all';
    const q = (req.nextUrl.searchParams.get('q') ?? '').trim();

    const where: Prisma.UserWhereInput = {
      AND: [
        q ? { OR: [{ phone: { contains: q } }, { fullName: { contains: q } }] } : {},
        filter === 'active' ? { isActive: true } : {},
        filter === 'blocked' ? { isActive: false } : {},
        filter === 'admins' ? { role: 'ADMIN' } : {},
        filter === 'partners' ? { role: 'PARTNER' } : {},
        filter === 'withNote' ? { adminNote: { not: null } } : {},
      ],
    };

    const users = await db.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 2000,
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        role: true,
        isActive: true,
        adminNote: true,
        lastLoginAt: true,
        createdAt: true,
        _count: { select: { orders: true, reviews: true, addresses: true } },
      },
    });

    const spentRows = users.length
      ? await db.order.groupBy({
          by: ['userId'],
          where: { userId: { in: users.map((u) => u.id) }, status: { not: 'CANCELED' } },
          _sum: { totalToman: true },
        })
      : [];
    const spentMap = new Map(spentRows.map((r) => [r.userId, r._sum.totalToman ?? 0]));

    const headers = [
      'نام و نام خانوادگی',
      'شماره موبایل',
      'ایمیل',
      'نقش',
      'وضعیت',
      'تعداد سفارش',
      'مجموع خرید (تومان)',
      'تعداد نظرات',
      'تعداد آدرس‌ها',
      'دارای یادداشت مدیر',
      'تاریخ عضویت',
      'آخرین ورود',
    ];

    const rows = users.map((u) => [
      u.fullName ?? 'مشتری پارس',
      u.phone,
      u.email ?? '',
      ROLE_LABELS[u.role] ?? u.role,
      u.isActive ? 'فعال' : 'مسدود',
      u._count.orders,
      spentMap.get(u.id) ?? 0,
      u._count.reviews,
      u._count.addresses,
      u.adminNote?.trim() ? 'بله' : 'خیر',
      formatJalaliDate(u.createdAt),
      u.lastLoginAt ? formatJalaliDate(u.lastLoginAt, { withTime: true }) : '',
    ]);

    return buildCsvResponse('pars-users.csv', headers, rows);
  } catch (e) {
    return handleError(e);
  }
}
