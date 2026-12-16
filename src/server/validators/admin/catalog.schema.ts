import { z } from 'zod';

/**
 * اعتبارسنجی ورودی لایه مدیریت کاتالوگ (فاز ۱۱.۲)
 * قانون: هیچ ورودی ادمین بدون zod به سرویس/دیتابیس نمی‌رسد (بخش ۱۵ مشخصات)
 *
 * نکته: ادمین هم «کاربر» است — ورودی‌اش می‌تواند اشتباه یا مخرب باشد؛
 * همان شدت اعتبارسنجی ورودی مشتری اینجا اعمال می‌شود.
 */

/** شناسه‌های cuid دیتابیس */
export const idParamSchema = z.string().regex(/^[a-z0-9]{20,40}$/i, 'شناسه نامعتبر است');

/** ——— واریانت وزنی ——— */

const variantBase = {
  weightGrams: z
    .number()
    .int()
    .min(10, 'وزن حداقل ۱۰ گرم')
    .max(5000, 'وزن حداکثر ۵۰۰۰ گرم'),
  priceToman: z
    .number()
    .int()
    .min(1_000, 'قیمت حداقل ۱٬۰۰۰ تومان')
    .max(100_000_000, 'قیمت نامعقول است'),
  // تخفیف فقط وقتی معنا دارد که از قیمت فعلی بیشتر باشد — بررسی تطبیقی در سرویس
  compareAtPriceToman: z.number().int().min(1_000).max(100_000_000).nullable().optional(),
  sku: z.string().trim().max(40).optional().nullable(),
  stock: z.number().int().min(0, 'موجودی نمی‌تواند منفی باشد').max(1_000_000),
  isActive: z.boolean().default(true),
};

/** POST /api/admin/products/[id]/variants */
export const adminVariantCreateSchema = z.object(variantBase).refine(
  (v) => !v.compareAtPriceToman || v.compareAtPriceToman > v.priceToman,
  { message: 'قیمت قبل از تخفیف باید بیشتر از قیمت فروش باشد', path: ['compareAtPriceToman'] }
);
export type AdminVariantCreate = z.infer<typeof adminVariantCreateSchema>;

/** PATCH /api/admin/variants/[id] — همه فیلدها اختیاری؛ تطبیق قیمت‌ها در سرویس */
export const adminVariantUpdateSchema = z
  .object({
    weightGrams: variantBase.weightGrams.optional(),
    priceToman: variantBase.priceToman.optional(),
    compareAtPriceToman: variantBase.compareAtPriceToman,
    sku: variantBase.sku,
    stock: variantBase.stock.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.compareAtPriceToman == null ||
      v.priceToman == null ||
      v.compareAtPriceToman > v.priceToman,
    { message: 'قیمت قبل از تخفیف باید بیشتر از قیمت فروش باشد', path: ['compareAtPriceToman'] }
  );
export type AdminVariantUpdate = z.infer<typeof adminVariantUpdateSchema>;

/** ——— تصویر محصول ——— */

/**
 * URL تصویر: مسیر نسبی عمومی (/images/…) یا فایل آپلودشده (/uploads/…)
 * — مسیرهای نسبی جلوی لینک خارجی/SSRF را می‌گیرند؛ فایل /uploads فقط از
 * POST /api/admin/upload می‌آید (ماجیک‌نمبر JPG/PNG/WebP + سقف ۲MB) و سرویس
 * هم وجود فیزیکی فایل در /public را بازبینی می‌کند (assertImageFileExists).
 */
const imageUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) =>
      /^\/[A-Za-z0-9._\-/]+\.(webp|png|jpg|jpeg|gif)$/i.test(v) ||
      /^https:\/\/[A-Za-z0-9.-]+\.blob\.vercel-storage\.com\/.+\.(webp|png|jpg|jpeg|gif)$/i.test(v),
    'مسیر تصویر باید نسبی یا آدرس معتبر رسانه باشد'
  );

/** POST /api/admin/products/[id]/images */
export const adminImageCreateSchema = z.object({
  url: imageUrlSchema,
  alt: z.string().trim().max(120).optional(),
  sortOrder: z.number().int().min(0).max(100).default(0),
});
export type AdminImageCreate = z.infer<typeof adminImageCreateSchema>;

/** PATCH /api/admin/images/[id] */
export const adminImageUpdateSchema = z.object({
  url: imageUrlSchema.optional(),
  alt: z.string().trim().max(120).optional(),
  sortOrder: z.number().int().min(0).max(100).optional(),
});
export type AdminImageUpdate = z.infer<typeof adminImageUpdateSchema>;
