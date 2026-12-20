import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { claimAdminPassword, getAdminSetupStatus } from '@/server/services/auth.service';
import { applyDeviceIdentity, getCartData } from '@/server/services/cart.service';
import { handleError, ok, readJson } from '@/server/lib/api';
import { SESSION_COOKIE, sessionCookieOptions } from '@/server/lib/auth';
import { adminSetupSchema } from '@/server/validators/auth.schema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/auth/admin-setup — بررسی نیاز به تنظیم رمز اولیه حساب مدیر
 */
export async function GET() {
  try {
    const status = await getAdminSetupStatus();
    return ok(status);
  } catch (e) {
    return handleError(e);
  }
}

/**
 * POST /api/auth/admin-setup — تنظیم یک‌بارمصرف و اتمیک رمز اولیه حساب مدیر
 * پس از اولین ثبت یا هنگام تنظیم ADMIN_PASSWORD در محیط سرور قفل می‌شود.
 */
export async function POST(req: NextRequest) {
  try {
    const body = adminSetupSchema.parse(await readJson(req));
    const result = await claimAdminPassword(body, req);
    const cart = await getCartData(result.cartId);

    const res = NextResponse.json({
      ok: true,
      data: { user: result.user, cart, sessionToken: result.sessionToken },
    });
    res.cookies.set(SESSION_COOKIE, result.sessionToken, sessionCookieOptions(req));
    applyDeviceIdentity(res, result.deviceId, req);
    return res;
  } catch (e) {
    return handleError(e);
  }
}
