import { z } from 'zod';
import { phoneSchema } from './auth.schema';

export const CONTACT_STATUSES = ['NEW', 'READ', 'REPLIED', 'CLOSED'] as const;

export const contactMessageCreateSchema = z.object({
  name: z.string().trim().min(2, 'نام حداقل ۲ کاراکتر باشد').max(80, 'نام حداکثر ۸۰ کاراکتر باشد'),
  phone: phoneSchema,
  subject: z.string().trim().min(2, 'موضوع حداقل ۲ کاراکتر باشد').max(120, 'موضوع حداکثر ۱۲۰ کاراکتر باشد'),
  message: z.string().trim().min(10, 'متن پیام حداقل ۱۰ کاراکتر باشد').max(3000, 'متن پیام حداکثر ۳۰۰۰ کاراکتر باشد'),
});

export const contactMessageUpdateSchema = z.object({
  status: z.enum(CONTACT_STATUSES).optional(),
  adminReply: z.string().trim().max(3000, 'پاسخ حداکثر ۳۰۰۰ کاراکتر باشد').nullable().optional(),
}).refine((v) => v.status !== undefined || v.adminReply !== undefined, {
  message: 'حداقل وضعیت یا متن پاسخ لازم است',
});

export const contactMessageListQuerySchema = z.object({
  status: z.enum([...CONTACT_STATUSES, 'all']).default('all'),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
