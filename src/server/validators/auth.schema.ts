import { z } from 'zod';
import { normalizePhone } from '@/lib/phone';
import { toEnDigits } from '@/lib/fa';

/**
 * اعتبارسنجی ورودی احراز هویت OTP (فاز ۹)
 * قانون پروژه: هیچ ورودی کاربر بدون zod به سرویس/دیتابیس نمی‌رسد (بخش ۱۵)
 */

/** شماره موبایل — نرمال‌شده به 09xxxxxxxxx؛ ارقام فارسی و +98 پذیرفته می‌شود */
export const phoneSchema = z
  .string()
  .min(4)
  .max(20)
  .transform((value, ctx) => {
    const normalized = normalizePhone(value);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'شماره موبایل معتبر نیست' });
      return z.NEVER;
    }
    return normalized;
  });

/** کد یک‌بارمصرف ۶ رقمی — ارقام فارسی هم پذیرفته می‌شود */
export const otpCodeSchema = z
  .string()
  .min(4)
  .max(10)
  .transform((value, ctx) => {
    const code = toEnDigits(value).replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) {
      ctx.addIssue({ code: 'custom', message: 'کد باید ۶ رقم باشد' });
      return z.NEVER;
    }
    return code;
  });

/** POST /api/auth/otp/request */
export const otpRequestSchema = z.object({
  phone: phoneSchema,
});
export type OtpRequestInput = z.infer<typeof otpRequestSchema>;

/** POST /api/auth/otp/verify */
export const otpVerifySchema = z.object({
  phone: phoneSchema,
  code: otpCodeSchema,
});
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;

/** رمز عبور برای ثبت‌نام/تنظیم — حداقل ۶ و حداکثر ۱۲۸ کاراکتر (بدون trim تا فاصله عمدی حفظ شود) */
export const passwordSchema = z
  .string()
  .min(6, 'رمز عبور حداقل ۶ کاراکتر باشد')
  .max(128, 'رمز عبور حداکثر ۱۲۸ کاراکتر باشد');

/** POST /api/auth/login — ورود با شماره موبایل (یوزرنیم) و رمز عبور */
export const passwordLoginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1, 'رمز عبور را وارد کنید').max(128),
});
export type PasswordLoginInput = z.infer<typeof passwordLoginSchema>;

/** POST /api/auth/register — ثبت‌نام با شماره موبایل و رمز عبور */
export const passwordRegisterSchema = z.object({
  phone: phoneSchema,
  password: passwordSchema,
  fullName: z
    .string()
    .trim()
    .min(2, 'نام و نام خانوادگی حداقل ۲ کاراکتر')
    .max(60, 'نام و نام خانوادگی حداکثر ۶۰ کاراکتر')
    .optional()
    .or(z.literal('')),
});
export type PasswordRegisterInput = z.infer<typeof passwordRegisterSchema>;

/** POST /api/auth/admin-setup — تنظیم اولیه رمز عبور حساب مدیر (فقط یک بار) */
export const adminSetupSchema = z.object({
  phone: phoneSchema,
  password: passwordSchema,
});
export type AdminSetupInput = z.infer<typeof adminSetupSchema>;

/** POST /api/auth/change-password — تغییر رمز عبور کاربر واردشده */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'رمز عبور فعلی را وارد کنید').max(128).optional().or(z.literal('')),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** POST /api/admin/users/[id]/reset-password — تنظیم مجدد رمز عبور کاربر توسط مدیر */
export const adminResetPasswordSchema = z.object({
  newPassword: passwordSchema,
});
export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordSchema>;
