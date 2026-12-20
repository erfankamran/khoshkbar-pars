import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { ApiError, handleError, ok, readJson } from '@/server/lib/api';
import { logAdminAction, requireAdmin } from '@/server/lib/rbac';
import { contactMessageUpdateSchema } from '@/server/validators/contact.schema';

export const dynamic = 'force-dynamic';

/** PATCH /api/admin/messages/[id] — تغییر وضعیت یا ثبت پاسخ روی پیام مشتری */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(req);
    const { id } = await params;
    const body = contactMessageUpdateSchema.parse(await readJson(req));

    const existing = await db.contactMessage.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!existing) throw ApiError.notFound('پیام یافت نشد');

    const replyText = body.adminReply === undefined ? undefined : body.adminReply?.trim() || null;
    const nextStatus =
      body.status ?? (replyText ? 'REPLIED' : existing.status === 'NEW' ? 'READ' : existing.status);

    const message = await db.contactMessage.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(replyText !== undefined
          ? {
              adminReply: replyText,
              repliedAt: replyText ? new Date() : null,
              repliedById: replyText ? admin.id : null,
            }
          : {}),
      },
      select: {
        id: true,
        status: true,
        adminReply: true,
        repliedAt: true,
        updatedAt: true,
      },
    });

    await logAdminAction(req, admin, 'CONTACT_MESSAGE_UPDATE', {
      messageId: id,
      status: nextStatus,
      replied: Boolean(replyText),
    });

    return ok({ message });
  } catch (e) {
    return handleError(e);
  }
}

/** DELETE /api/admin/messages/[id] — حذف پیام مشتری */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(req);
    const { id } = await params;

    const existing = await db.contactMessage.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw ApiError.notFound('پیام یافت نشد');

    await db.contactMessage.delete({ where: { id } });
    await logAdminAction(req, admin, 'CONTACT_MESSAGE_DELETE', { messageId: id });
    return ok({ deleted: true });
  } catch (e) {
    return handleError(e);
  }
}
