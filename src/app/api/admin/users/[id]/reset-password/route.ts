import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { ApiError, handleError, ok, readJson } from '@/server/lib/api';
import { logAdminAction, requireAdmin } from '@/server/lib/rbac';
import { hashPassword } from '@/server/lib/password';
import { adminResetPasswordSchema } from '@/server/validators/auth.schema';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/users/[id]/reset-password — تنظیم مجدد رمز عبور مشتری توسط مدیر
 * - برای امنیت، تغییر رمز حساب‌های مدیر از این مسیر مجاز نیست
 * - پس از تغییر رمز، همه نشست‌های فعال کاربر باطل می‌شوند
 * - رمز خام هرگز در پاسخ یا SecurityLog ذخیره نمی‌شود
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(req);
    const { id } = await params;
    const body = adminResetPasswordSchema.parse(await readJson(req));

    const target = await db.user.findUnique({
      where: { id },
      select: { id: true, phone: true, role: true },
    });
    if (!target) throw ApiError.notFound('کاربر یافت نشد');
    if (target.role === 'ADMIN') {
      throw new ApiError(
        403,
        'ADMIN_RESET_FORBIDDEN',
        'تغییر رمز حساب مدیر فقط از بخش امنیت حساب خودش مجاز است'
      );
    }

    const newHash = await hashPassword(body.newPassword);
    await db.$transaction([
      db.user.update({
        where: { id },
        data: { passwordHash: newHash },
      }),
      db.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await logAdminAction(req, admin, 'USER_PASSWORD_RESET', {
      targetUserId: id,
      targetPhone: target.phone,
    });

    return ok({ reset: true });
  } catch (e) {
    return handleError(e);
  }
}
