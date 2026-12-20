import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { loginWithPassword } from '@/server/services/auth.service';
import { applyDeviceIdentity, getCartData } from '@/server/services/cart.service';
import { handleError, readJson } from '@/server/lib/api';
import { SESSION_COOKIE, sessionCookieOptions } from '@/server/lib/auth';
import { passwordLoginSchema } from '@/server/validators/auth.schema';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/login — ورود با شماره موبایل (یوزرنیم) و رمز عبور
 * پاسخ: user + cart (پس از ادغام) — کوکی pars_session HttpOnly ست می‌شود
 */
export async function POST(req: NextRequest) {
  try {
    const body = passwordLoginSchema.parse(await readJson(req));
    const result = await loginWithPassword(body, req);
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
