import type { NextRequest } from 'next/server';
import { requireAdmin } from '@/server/lib/rbac';
import { handleError, ok, readJson } from '@/server/lib/api';
import { reorderAdminCategories } from '@/server/services/admin/categories.service';
import { categoryReorderSchema } from '@/server/validators/admin.schema';

export const dynamic = 'force-dynamic';

/** POST /api/admin/categories/reorder — ذخیره ترتیب نمایش دسته‌بندی‌ها */
export async function POST(req: NextRequest) {
  try {
    await requireAdmin(req);
    const body = categoryReorderSchema.parse(await readJson(req));
    return ok(await reorderAdminCategories(body.ids));
  } catch (e) {
    return handleError(e);
  }
}
