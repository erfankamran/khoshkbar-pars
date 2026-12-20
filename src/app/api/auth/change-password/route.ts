import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { ApiError, handleError, ok, readJson } from '@/server/lib/api';
import { getSessionToken, requestIp, sha256 } from '@/server/lib/auth';
import { requireUser } from '@/server/lib/rbac';
import { hashPassword, verifyPassword } from '@/server/lib/password';
import { changePasswordSchema } from '@/server/validators/auth.schema';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/change-password — تغییر رمز عبور کاربر واردشده
 * - اگر کاربر قبلاً رمز دارد، رمز فعلی الزامی و با scrypt بررسی می‌شود
 * - سایر نشست‌های فعال کاربر پس از تغییر رمز باطل می‌شوند (نشست فعلی حفظ می‌شود)
 */
export async function POST(req: NextRequest) {
  try {
    const sessionUser = await requireUser(req);
    const body = changePasswordSchema.parse(await readJson(req));

    const user = await db.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, phone: true, role: true, passwordHash: true },
    });
    if (!user) throw ApiError.notFound('کاربر یافت نشد');

    if (user.role === 'ADMIN' && process.env.ADMIN_PASSWORD?.trim()) {
      throw new ApiError(
        409,
        'ADMIN_PASSWORD_ENV_LOCKED',
        'رمز مدیر از طریق متغیر محیطی ADMIN_PASSWORD روی سرور تنظیم شده و باید از تنظیمات Vercel تغییر داده شود'
      );
    }

    if (user.passwordHash) {
      if (!body.currentPassword) {
        throw new ApiError(400, 'CURRENT_PASSWORD_REQUIRED', 'رمز عبور فعلی را وارد کنید');
      }
      const valid = await verifyPassword(body.currentPassword, user.passwordHash);
      if (!valid) {
        throw new ApiError(400, 'INVALID_CURRENT_PASSWORD', 'رمز عبور فعلی اشتباه است');
      }
    }

    const newHash = await hashPassword(body.newPassword);
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    // ابطال سایر نشست‌های فعال کاربر به جز نشست جاری
    const currentToken = getSessionToken(req);
    const currentHash = currentToken ? sha256(currentToken) : null;
    await db.session.updateMany({
      where: {
        userId: user.id,
        revokedAt: null,
        ...(currentHash ? { tokenHash: { not: currentHash } } : {}),
      },
      data: { revokedAt: new Date() },
    });

    await db.securityLog
      .create({
        data: {
          event: 'PASSWORD_CHANGE',
          userId: user.id,
          phone: user.phone,
          ip: requestIp(req),
          meta: JSON.stringify({ hadPassword: Boolean(user.passwordHash) }),
        },
      })
      .catch(() => undefined);

    return ok({ changed: true });
  } catch (e) {
    return handleError(e);
  }
}
