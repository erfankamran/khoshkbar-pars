import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { ApiError, handleError, ok, readJson } from '@/server/lib/api';
import { getSessionUser, requestIp } from '@/server/lib/auth';
import { contactMessageCreateSchema } from '@/server/validators/contact.schema';
import { notifyAdmins } from '@/server/services/notification-center.service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/contact — ثبت پیام جدید از فرم تماس با ما / پشتیبانی
 * - محدودیت نرخ سمت سرور: حداکثر ۵ پیام در هر ساعت به ازای IP
 * - اگر کاربر وارد حساب باشد، userId به پیام متصل می‌شود
 */
export async function POST(req: NextRequest) {
  try {
    const ip = requestIp(req);
    const body = contactMessageCreateSchema.parse(await readJson(req));
    const sessionUser = await getSessionUser(req);

    // محدودیت نرخ ضداسپم با SecurityLog
    if (ip) {
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const recentCount = await db.securityLog.count({
        where: {
          event: 'CONTACT_SUBMIT',
          ip,
          createdAt: { gte: hourAgo },
        },
      });
      if (recentCount >= 5) {
        throw new ApiError(
          429,
          'CONTACT_RATE_LIMIT',
          'تعداد پیام‌های ارسالی شما در ساعت گذشته زیاد است — کمی بعد دوباره تلاش کنید'
        );
      }
    }

    const created = await db.contactMessage.create({
      data: {
        userId: sessionUser?.id ?? null,
        name: body.name,
        phone: body.phone,
        subject: body.subject,
        message: body.message,
        status: 'NEW',
      },
      select: {
        id: true,
        status: true,
        createdAt: true,
      },
    });

    await db.securityLog
      .create({
        data: {
          event: 'CONTACT_SUBMIT',
          userId: sessionUser?.id ?? null,
          phone: body.phone,
          ip,
          meta: JSON.stringify({ messageId: created.id }),
        },
      })
      .catch(() => undefined);

    // اعلان داخل پنل به مدیرها (خطا نباید ثبت پیام را بشکند)
    await notifyAdmins({
      type: 'SYSTEM',
      title: `پیام جدید از ${body.name}`,
      body: body.subject.slice(0, 120),
      url: '/admin/messages',
    }).catch(() => undefined);

    return ok({ message: created });
  } catch (e) {
    return handleError(e);
  }
}
