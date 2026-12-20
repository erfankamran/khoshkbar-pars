import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/server/lib/rbac';
import { handleError, ok, parseQuery } from '@/server/lib/api';
import { listAdminUserOrders } from '@/server/services/admin/users.service';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  skip: z.coerce.number().int().min(0).max(10_000).default(0),
  take: z.coerce.number().int().min(1).max(50).default(10),
});

/**
 * GET /api/admin/users/[id]/orders — صفحه‌بندی سفارش‌های یک کاربر
 * برای دکمه «نمایش بیشتر» داخل دیالوگ جزئیات کاربر
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin(req);
    const { id } = await params;
    const query = parseQuery(querySchema, req.nextUrl.searchParams);
    return ok(await listAdminUserOrders(id, query.skip, query.take));
  } catch (e) {
    return handleError(e);
  }
}
