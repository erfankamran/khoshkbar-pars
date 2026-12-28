import { Prisma } from '@prisma/client';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { db } from '@/lib/db';
import { isVercelBlobUrl } from '@/lib/avatars';
import { ApiError } from '@/server/lib/api';
import { CACHE_TAGS, revalidateStoreCache } from '@/server/lib/cache-tags';
import { resolveMediaPath } from '@/server/services/media.service';
import type {
  AdminImageCreate,
  AdminImageUpdate,
  AdminVariantCreate,
  AdminVariantUpdate,
} from '@/server/validators/admin/catalog.schema';

// ------------------------------------------------------------
// helpers
// ------------------------------------------------------------

function isForeignKeyViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003';
}

/**
 * اعتبارسنجی وجود فایل تصویر:
 * - Vercel Blob URL: توسط schema تأیید شده است
 * - مسیرهای آپلودی /api/media/...: بررسی امنیت سگمنت + وجود فایل در storage/media
 * - مسیرهای استاتیک /images/... و /uploads/...: بررسی وجود درون پوشهٔ public با جلوگیری از خروج مسیر
 */
function assertImageFileExists(url: string): void {
  if (isVercelBlobUrl(url)) return;

  if (url.startsWith('/api/media/')) {
    const segments = url.slice('/api/media/'.length).split('/').filter(Boolean);
    const mediaPath = resolveMediaPath(segments);
    if (!existsSync(mediaPath)) {
      throw new ApiError(400, 'IMAGE_NOT_FOUND', 'فایل تصویر آپلودشده یافت نشد');
    }
    return;
  }

  const publicRoot = path.resolve(process.cwd(), 'public');
  const relative = url.replace(/^\/+/, '');
  const resolved = path.resolve(publicRoot, relative);
  if (!resolved.startsWith(publicRoot + path.sep)) {
    throw new ApiError(400, 'VALIDATION', 'مسیر تصویر نامعتبر است');
  }
  if (!existsSync(resolved)) {
    throw new ApiError(400, 'IMAGE_NOT_FOUND', 'فایل تصویر در مسیر /public یافت نشد');
  }
}

// ------------------------------------------------------------
// محصولات — لیست و جزئیات
// ------------------------------------------------------------

export interface AdminProductListItemDTO {
  id: string;
  slug: string;
  title: string;
  isActive: boolean;
  isSuggested: boolean;
  salesCount: number;
  createdAt: string;
  updatedAt: string;
  category: { id: string; slug: string; title: string };
  image: { url: string; alt: string | null } | null;
  variantCount: number;
  totalStock: number;
  minPriceToman: number;
  maxPriceToman: number;
  hasDiscount: boolean;
}

export interface AdminVariantDTO {
  id: string;
  weightGrams: number;
  priceToman: number;
  compareAtPriceToman: number | null;
  sku: string | null;
  stock: number;
  isActive: boolean;
  /** آیا در سفارش ثبت‌شده استفاده شده؟ (حذف ممنوع — غیرفعال‌سازی جایگزین) */
  hasOrders: boolean;
}

export interface AdminProductDetailDTO extends AdminProductListItemDTO {
  shortDescription: string | null;
  description: string | null;
  attributes: Array<{ k: string; v: string }>;
  variants: AdminVariantDTO[];
  images: Array<{ id: string; url: string; alt: string | null; sortOrder: number }>;
  /** آیا خود محصول در هیچ سفارشی هست؟ (حذف سخت ممکن نیست) */
  hasOrders: boolean;
}

const LIST_SELECT = {
  id: true,
  slug: true,
  title: true,
  isActive: true,
  isSuggested: true,
  salesCount: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, slug: true, title: true } },
  images: {
    select: { url: true, alt: true },
    orderBy: { sortOrder: Prisma.SortOrder.asc },
    take: 1,
  },
  variants: {
    // ادمین واریانت‌های غیرفعال را هم می‌بیند (فروشگاه فقط فعال‌ها)
    select: {
      priceToman: true,
      compareAtPriceToman: true,
      stock: true,
    },
  },
} satisfies Prisma.ProductSelect;

type AdminProductRow = Prisma.ProductGetPayload<{ select: typeof LIST_SELECT }>;

function toListItemDTO(p: AdminProductRow): AdminProductListItemDTO {
  const prices = p.variants.map((v) => v.priceToman);
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    isActive: p.isActive,
    isSuggested: p.isSuggested,
    salesCount: p.salesCount,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    category: p.category,
    image: p.images[0] ?? null,
    variantCount: p.variants.length,
    totalStock: p.variants.reduce((s, v) => s + v.stock, 0),
    minPriceToman: prices.length ? Math.min(...prices) : 0,
    maxPriceToman: prices.length ? Math.max(...prices) : 0,
    hasDiscount: p.variants.some(
      (v) => v.compareAtPriceToman != null && v.compareAtPriceToman > v.priceToman
    ),
  };
}

export async function getAdminProduct(id: string): Promise<AdminProductDetailDTO> {
  const p = await db.product.findUnique({
    where: { id },
    select: {
      ...LIST_SELECT,
      shortDescription: true,
      description: true,
      attributes: true,
      images: {
        select: { id: true, url: true, alt: true, sortOrder: true },
        orderBy: { sortOrder: Prisma.SortOrder.asc },
      },
      variants: {
        orderBy: { weightGrams: Prisma.SortOrder.asc },
        select: {
          id: true,
          weightGrams: true,
          priceToman: true,
          compareAtPriceToman: true,
          sku: true,
          stock: true,
          isActive: true,
        },
      },
    },
  });
  if (!p) throw ApiError.notFound('محصول یافت نشد');

  // کدام واریانت‌ها سفارش‌خورده‌اند؟ (یک groupBy برای همه واریانت‌ها — بدون N+1)
  const orderedRows = await db.orderItem.groupBy({
    by: ['variantId'],
    where: { variantId: { in: p.variants.map((v) => v.id) } },
    _count: { _all: true },
  });
  const orderedSet = new Set(orderedRows.map((r) => r.variantId));

  const hasOrders = await db.orderItem.count({ where: { productId: id }, take: 1 });

  let attributes: Array<{ k: string; v: string }> = [];
  if (p.attributes) {
    try {
      const parsed: unknown = JSON.parse(p.attributes);
      if (Array.isArray(parsed)) {
        attributes = parsed.filter(
          (x): x is { k: string; v: string } =>
            !!x &&
            typeof x === 'object' &&
            typeof (x as { k?: unknown }).k === 'string' &&
            typeof (x as { v?: unknown }).v === 'string'
        );
      }
    } catch {
      /* داده خراب → خالی؛ صفحه ادیتور نمی‌شکند */
    }
  }

  return {
    ...toListItemDTO(p),
    shortDescription: p.shortDescription,
    description: p.description,
    attributes,
    hasOrders: hasOrders > 0,
    variants: p.variants.map((v) => ({
      id: v.id,
      weightGrams: v.weightGrams,
      priceToman: v.priceToman,
      compareAtPriceToman: v.compareAtPriceToman,
      sku: v.sku,
      stock: v.stock,
      isActive: v.isActive,
      hasOrders: orderedSet.has(v.id),
    })),
    images: p.images,
  };
}

// ------------------------------------------------------------
// واریانت وزنی
// ------------------------------------------------------------

export async function createVariant(
  productId: string,
  input: AdminVariantCreate
): Promise<AdminProductDetailDTO> {
  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true },
  });
  if (!product) throw ApiError.notFound('محصول یافت نشد');

  const dup = await db.productVariant.findUnique({
    where: { productId_weightGrams_isWholesale: { productId, weightGrams: input.weightGrams, isWholesale: false } },
    select: { id: true },
  });
  if (dup)
    throw new ApiError(409, 'WEIGHT_EXISTS', 'برای این وزن قبلاً واریانت ساخته شده است');

  await db.productVariant.create({
    data: {
      productId,
      weightGrams: input.weightGrams,
      priceToman: input.priceToman,
      compareAtPriceToman: input.compareAtPriceToman ?? null,
      sku: input.sku ?? null,
      stock: input.stock,
      isActive: input.isActive,
    },
  });

  return getAdminProduct(productId);
}

export async function updateVariant(
  id: string,
  input: AdminVariantUpdate
): Promise<AdminProductDetailDTO> {
  const existing = await db.productVariant.findUnique({
    where: { id },
    select: { id: true, productId: true, weightGrams: true, priceToman: true, compareAtPriceToman: true },
  });
  if (!existing) throw ApiError.notFound('واریانت یافت نشد');

  if (input.weightGrams && input.weightGrams !== existing.weightGrams) {
    const dup = await db.productVariant.findUnique({
      where: {
        productId_weightGrams_isWholesale: {
          productId: existing.productId,
          weightGrams: input.weightGrams,
          isWholesale: false,
        },
      },
      select: { id: true },
    });
    if (dup)
      throw new ApiError(409, 'WEIGHT_EXISTS', 'برای این وزن قبلاً واریانت ساخته شده است');
  }

  // تطبیق قیمت نهایی (بعد از ادغام فیلدهای ارسالی با موجود) — PATCH جزئی امن می‌ماند
  const nextPrice = input.priceToman ?? existing.priceToman;
  const nextCompare = input.compareAtPriceToman ?? existing.compareAtPriceToman;
  if (nextCompare != null && nextCompare <= nextPrice) {
    throw new ApiError(
      400,
      'VALIDATION',
      'قیمت قبل از تخفیف باید بیشتر از قیمت فروش باشد'
    );
  }

  await db.productVariant.update({
    where: { id },
    data: {
      weightGrams: input.weightGrams,
      priceToman: input.priceToman,
      compareAtPriceToman: input.compareAtPriceToman,
      sku: input.sku,
      stock: input.stock,
      isActive: input.isActive,
    },
  });

  return getAdminProduct(existing.productId);
}

export async function deleteVariant(id: string): Promise<{ deleted: true }> {
  const existing = await db.productVariant.findUnique({
    where: { id },
    select: { id: true, productId: true },
  });
  if (!existing) throw ApiError.notFound('واریانت یافت نشد');

  try {
    await db.productVariant.delete({ where: { id } });
    return { deleted: true };
  } catch (e) {
    if (isForeignKeyViolation(e)) {
      throw new ApiError(
        409,
        'HAS_REFERENCES',
        'این واریانت سابقه سفارش دارد و حذف آن ممکن نیست — آن را غیرفعال کنید'
      );
    }
    throw e;
  }
}

// ------------------------------------------------------------
// تصاویر محصول
// ------------------------------------------------------------

export async function createImage(
  productId: string,
  input: AdminImageCreate
): Promise<AdminProductDetailDTO> {
  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true },
  });
  if (!product) throw ApiError.notFound('محصول یافت نشد');

  assertImageFileExists(input.url);

  await db.productImage.create({
    data: {
      productId,
      url: input.url,
      alt: input.alt ?? null,
      sortOrder: input.sortOrder,
    },
  });

  revalidateStoreCache(CACHE_TAGS.HOME, CACHE_TAGS.FEED);
  return getAdminProduct(productId);
}

export async function updateImage(
  id: string,
  input: AdminImageUpdate
): Promise<AdminProductDetailDTO> {
  const existing = await db.productImage.findUnique({
    where: { id },
    select: { id: true, productId: true, url: true },
  });
  if (!existing) throw ApiError.notFound('تصویر یافت نشد');

  if (input.url && input.url !== existing.url) assertImageFileExists(input.url);

  await db.productImage.update({
    where: { id },
    data: {
      url: input.url,
      alt: input.alt,
      sortOrder: input.sortOrder,
    },
  });

  revalidateStoreCache(CACHE_TAGS.HOME, CACHE_TAGS.FEED);
  return getAdminProduct(existing.productId);
}

export async function deleteImage(id: string): Promise<{ deleted: true }> {
  const existing = await db.productImage.findUnique({
    where: { id },
    select: { id: true, productId: true },
  });
  if (!existing) throw ApiError.notFound('تصویر یافت نشد');

  await db.productImage.delete({ where: { id } });
  revalidateStoreCache(CACHE_TAGS.HOME, CACHE_TAGS.FEED);
  return { deleted: true };
}

// ------------------------------------------------------------
// دسته‌بندی‌ها
// ------------------------------------------------------------

export interface AdminCategoryDTO {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
  activeProductCount: number;
}
