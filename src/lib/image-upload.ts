import { toFaDigits } from '@/lib/fa';

/**
 * ابزار مشترک کلاینت برای اعتبارسنجی و نمایش نتیجهٔ فشرده‌سازی/آپلود تصاویر
 */

export const ACCEPTED_IMAGE_ATTR = 'image/jpeg,image/png,image/webp,image/gif';

const ACCEPTED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ACCEPTED_EXT_RE = /\.(jpe?g|png|webp|gif)$/i;

/** سقف حجم فایل خام ورودی ادمین قبل از فشرده‌سازی سمت سرور */
export const MAX_ADMIN_UPLOAD_MB = 12;

/** سقف حجم فایل خام آواتار کاربر قبل از فشرده‌سازی سمت سرور */
export const MAX_AVATAR_UPLOAD_MB = 6;

/**
 * بررسی فرمت فایل — برخی مرورگرهای موبایل `file.type` را خالی می‌فرستند؛
 * در آن حالت پسوند فایل بررسی می‌شود و اعتبارسنجی قطعی با magic bytes سمت سرور است.
 */
export function isAcceptedImageFile(file: File): boolean {
  if (file.type && ACCEPTED_MIMES.has(file.type.toLowerCase())) return true;
  if (!file.type && ACCEPTED_EXT_RE.test(file.name)) return true;
  return false;
}

export function formatBytesFa(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${toFaDigits((bytes / (1024 * 1024)).toFixed(1))} مگابایت`;
  }
  return `${toFaDigits(Math.max(1, Math.round(bytes / 1024)))} کیلوبایت`;
}

export interface UploadedMediaSummary {
  bytes: number;
  originalBytes?: number;
  savingsPercent?: number;
  convertedToWebp?: boolean;
  mime?: string;
}

/** پیام کوتاه و شفاف فارسی از نتیجهٔ فشرده‌سازی/تبدیل به WebP */
export function formatUploadSummaryFa(meta: UploadedMediaSummary): string {
  const sizeText = formatBytesFa(meta.bytes);
  const savings = meta.savingsPercent ?? 0;
  if (meta.convertedToWebp && savings > 0) {
    return `تبدیل به WebP و فشرده شد (${sizeText}، ${toFaDigits(savings)}٪ کاهش حجم)`;
  }
  if (meta.convertedToWebp) {
    return `به فرمت WebP تبدیل شد (${sizeText})`;
  }
  if (savings > 0) {
    return `فشرده و ذخیره شد (${sizeText}، ${toFaDigits(savings)}٪ کاهش حجم)`;
  }
  return `ذخیره شد (${sizeText})`;
}
