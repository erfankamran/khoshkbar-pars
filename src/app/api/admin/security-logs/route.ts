import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { handleError, ok, parseQuery } from '@/server/lib/api';
import { requireAdmin } from '@/server/lib/rbac';
import type { Prisma } from '@prisma/client';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  event: z.string().trim().max(64).default('all'),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

/** GET /api/admin/security-logs — مشاهده لاگ‌های امنیتی و فعالیت مدیران */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const query = parseQuery(querySchema, req.nextUrl.searchParams);

    const where: Prisma.SecurityLogWhereInput = {
      AND: [
        query.event !== 'all' ? { event: query.event } : {},
        query.q
          ? {
              OR: [
                { phone: { contains: query.q } },
                { ip: { contains: query.q } },
                { event: { contains: query.q } },
              ],
            }
          : {},
      ],
    };

    const [logs, total, eventsRaw] = await Promise.all([
      db.securityLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          event: true,
          userId: true,
          phone: true,
          ip: true,
          meta: true,
          createdAt: true,
        },
      }),
      db.securityLog.count({ where }),
      db.securityLog.groupBy({
        by: ['event'],
        _count: { _all: true },
        orderBy: { _count: { event: 'desc' } },
        take: 25,
      }),
    ]);

    return ok({
      logs,
      total,
      page: query.page,
      pageSize: query.pageSize,
      events: eventsRaw.map((e) => ({ event: e.event, count: e._count._all })),
    });
  } catch (e) {
    return handleError(e);
  }
}
