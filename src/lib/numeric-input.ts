import { toFaDigits } from '@/lib/fa';

/**
 * ابزار مشترک برای فیلدهای عددی موبایل‌فرست و متن alt خودکار تصاویر
 *
 * - ارقام فارسی (۰-۹) و عربی (٠-٩) را خودکار به انگلیسی تبدیل می‌کند.
 * - برای فیلدهای قیمت و موجودی با `type="text" inputMode="numeric"` کار می‌کند
 *   تا کیبورد تمام‌عددی باز شود و مشکل صفر اضافی (`0`) یا اسکرول ناخواسته حذف شود.
 */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** تبدیل همه ارقام فارسی و عربی رشته به انگلیسی */
export function toEnDigits(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (ch) => String(FA_DIGITS.indexOf(ch)))
    .replace(/[٠-٩]/g, (ch) => String(AR_DIGITS.indexOf(ch)));
}

/** نگه‌داشتن فقط ارقام انگلیسی (مناسب قیمت، موجودی، وزن گرم، کد پستی، ترتیب) */
export function sanitizeDigits(raw: string): string {
  return toEnDigits(raw).replace(/\D+/g, '');
}

/** حذف صفرهای اضافه ابتدای عدد صحیح (اما '0' تنها را برای موجودی حفظ می‌کند) */
export function normalizeIntegerInput(raw: string): string {
  const digits = sanitizeDigits(raw);
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '');
}

/** نگه‌داشتن عدد اعشاری معتبر (مناسب وزن/موجودی کیلوگرم عمده) */
export function sanitizeDecimal(raw: string): string {
  const en = toEnDigits(raw).replace(/[٫,،]/g, '.').replace(/[^0-9.]/g, '');
  const dot = en.indexOf('.');
  if (dot === -1) return en;
  return `${en.slice(0, dot + 1)}${en.slice(dot + 1).replace(/\./g, '')}`;
}

/** تبدیل امن رشته عدد صحیح به number (خالی/نامعتبر → 0) */
export function parseIntOrZero(raw: string): number {
  const digits = sanitizeDigits(raw);
  if (!digits) return 0;
  const n = Number.parseInt(digits, 10);
  return Number.isFinite(n) ? n : 0;
}

/** تبدیل امن رشته عدد اعشاری به number (خالی/نامعتبر → 0) */
export function parseDecimalOrZero(raw: string): number {
  const cleaned = sanitizeDecimal(raw);
  if (!cleaned) return 0;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/** نمایش خوانای عدد با جداکننده هزارگان (مثلاً 250000 → "250,000") */
export function formatGroupedDigits(raw: string): string {
  const digits = sanitizeDigits(raw);
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * انتخاب خودکار متن فیلد هنگام فوکوس — اگر مقدار صفر باشد پاک‌سازی نمی‌شود
 * مگر کاربر بخواهد روی آن بنویسد، اما انتخاب کامل متن باعث می‌شود با اولین
 * کلید عددِ جدید جایگزین شود و هیچ صفر مزاحمی باقی نماند.
 */
export function selectInputOnFocus(e: React.FocusEvent<HTMLInputElement>): void {
  const el = e.currentTarget;
  // در برخی مرورگرهای موبایل setSelectionRange/select باید بعد از رویداد focus اجرا شود
  requestAnimationFrame(() => {
    try {
      el.select();
    } catch {
      /* نادیده */
    }
  });
}

/**
 * ساخت متن alt خودکار سئوپسند برای تصویر محصول بر اساس عنوان و شماره تصویر
 * - تصویر اول: خود عنوان محصول
 * - تصاویر بعدی: «عنوان محصول - تصویر ۲» و...
 */
export function buildAutoImageAlt(title: string, index: number, maxLength = 120): string {
  const cleanTitle = title.trim();
  if (!cleanTitle) return '';
  const suffix = index > 0 ? ` - تصویر ${toFaDigits(index + 1)}` : '';
  const allowedTitleLen = Math.max(1, maxLength - suffix.length);
  return `${cleanTitle.slice(0, allowedTitleLen).trim()}${suffix}`;
}
