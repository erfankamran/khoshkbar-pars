import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { registerWithPassword } from '@/server/services/auth.service';
import { applyDeviceIdentity, getCartData } from '@/server/services/cart.service';
import { handleError, readJson } from '@/server/lib/api';
import { SESSION_COOKIE, sessionCookieOptions } from '@/server/lib/auth';
import { passwordRegisterSchema } from '@/server/validators/auth.schema';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/register — ثبت‌نام با شماره موبایل (یوزرنیم) و رمز عبور
 * پاسخ: user + cart (پس از ادغام) — کوکی pars_session HttpOnly ست می‌شود
 */
export async function POST(req: NextRequest) {
  try {
    const body = passwordRegisterSchema.parse(await readJson(req));
    const result = await registerWithPassword(body, req);
    const cart = await getCartData(result.cartId);

    const res = NextResponse.json(
      {
        ok: true,
        data: { user: result.user, cart, sessionToken: result.sessionToken },
      },
      { status: 201 }
    );
    res.cookies.set(SESSION_COOKIE, result.sessionToken, sessionCookieOptions(req));
    applyDeviceIdentity(res, result.deviceId, req);
    return res;
  } catch (e) {
    return handleError(e);
  }
}
