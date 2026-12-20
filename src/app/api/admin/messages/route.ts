import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { handleError, ok, parseQuery } from '@/server/lib/api';
import { requireAdmin } from '@/server/lib/rbac';
import { contactMessageListQuerySchema } from '@/server/validators/contact.schema';
import type { Prisma } from '@prisma/client';

export const dynamic = 'force-dynamic';

/** GET /api/admin/messages — صندوق پیام‌های مشتریان (فقط مدیر) */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const query = parseQuery(contactMessageListQuerySchema, req.nextUrl.searchParams);

    const where: Prisma.ContactMessageWhereInput = {
      AND: [
        query.status !== 'all' ? { status: query.status } : {},
        query.q
          ? {
              OR: [
                { name: { contains: query.q } },
                { phone: { contains: query.q } },
                { subject: { contains: query.q } },
                { message: { contains: query.q } },
              ],
            }
          : {},
      ],
    };

    const [messages, total, grouped] = await Promise.all([
      db.contactMessage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          userId: true,
          name: true,
          phone: true,
          subject: true,
          message: true,
          status: true,
          adminReply: true,
          repliedAt: true,
          createdAt: true,
          updatedAt: true,
          user: { select: { id: true, fullName: true, phone: true } },
        },
      }),
      db.contactMessage.count({ where }),
      db.contactMessage.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const counts: Record<string, number> = { all: 0, NEW: 0, READ: 0, REPLIED: 0, CLOSED: 0 };
    for (const g of grouped) {
      counts[g.status] = g._count._all;
      counts.all += g._count._all;
    }

    return ok({ messages, total, counts, page: query.page, pageSize: query.pageSize });
  } catch (e) {
    return handleError(e);
  }
}
