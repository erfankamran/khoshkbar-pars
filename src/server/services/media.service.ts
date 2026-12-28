import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { del, list, put } from '@vercel/blob';
import { ApiError } from '@/server/lib/api';
import {
  optimizeImageToWebp,
  sniffImageMime,
  type AllowedImageMime,
  type ImageProfileKey,
} from '@/server/lib/image-optimizer';
import { isVercelBlobUrl } from '@/lib/avatars';
import { db } from '@/lib/db';

function getBlobToken(): string | undefined {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  return token ? token : undefined;
}

function isVercelBlobConfigured(): boolean {
  return Boolean(
    getBlobToken() ||
      (process.env.VERCEL_OIDC_TOKEN?.trim() && process.env.BLOB_STORE_ID?.trim())
  );
}

/** تبدیل خطاهای Vercel Blob به پیام فارسی شفاف بدون افشای کلیدها */
function mapBlobError(err: unknown, action: 'upload' | 'list' | 'delete'): ApiError {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`[media] Vercel Blob ${action} failed:`, err);

  if (/private store|cannot use public access/i.test(msg)) {
    return new ApiError(
      503,
      'BLOB_ACCESS_MISMATCH',
      'فضای ذخیره‌سازی Vercel Blob به صورت خصوصی (Private) ساخته شده است؛ لطفاً دسترسی Public را فعال کنید یا یک Store عمومی متصل کنید.'
    );
  }
  if (/store does not exist|store.*not found/i.test(msg)) {
    return new ApiError(
      503,
      'BLOB_STORE_NOT_FOUND',
      'فضای ذخیره‌سازی Vercel Blob متصل به توکن فعلی یافت نشد؛ Store را در تنظیمات Vercel بررسی و متغیر BLOB_READ_WRITE_TOKEN را به‌روز کنید.'
    );
  }
  if (/no blob credentials|no read-write token|forbidden|unauthorized|invalid token|401|403/i.test(msg)) {
    return new ApiError(
      503,
      'BLOB_AUTH_ERROR',
      'احراز هویت فضای ذخیره‌سازی ابری (Vercel Blob) ناموفق است؛ متغیر BLOB_READ_WRITE_TOKEN را در تنظیمات سرور بررسی کنید.'
    );
  }
  if (/quota|limit|storage.*full|402|429/i.test(msg)) {
    return new ApiError(
      507,
      'STORAGE_FULL',
      'سقف مصرف فضای ذخیره‌سازی ابری (Vercel Blob) پر شده است.'
    );
  }
  return new ApiError(
    502,
    'STORAGE_ERROR',
    action === 'upload'
      ? 'آپلود تصویر در فضای ذخیره‌سازی ابری انجام نشد — دوباره تلاش کنید.'
      : action === 'delete'
        ? 'حذف تصویر از فضای ذخیره‌سازی ابری انجام نشد.'
        : 'دریافت فهرست تصاویر از فضای ذخیره‌سازی ابری انجام نشد.'
  );
}

/** تبدیل خطاهای دیسک (مانند EROFS روی سرورهای read-only) به پیام فارسی شفاف */
function mapFsError(err: unknown, action: 'upload' | 'delete'): ApiError {
  const code = (err as { code?: string } | null)?.code;
  console.error(`[media] local fs ${action} failed (${code ?? 'unknown'}):`, err);

  if (code === 'EROFS' || code === 'EACCES' || code === 'EPERM') {
    return new ApiError(
      503,
      'STORAGE_NOT_CONFIGURED',
      'روی این سرور اجازه نوشتن فایل وجود ندارد. برای ذخیره تصاویر، فضای ذخیره‌سازی ابری Vercel Blob (متغیر BLOB_READ_WRITE_TOKEN) را متصل و دوباره دیپلوی کنید.'
    );
  }
  if (code === 'ENOSPC') {
    return new ApiError(507, 'STORAGE_FULL', 'فضای دیسک سرور برای ذخیره تصویر کافی نیست.');
  }
  return new ApiError(
    500,
    'STORAGE_ERROR',
    action === 'upload'
      ? 'ذخیره تصویر روی دیسک سرور انجام نشد.'
      : 'حذف تصویر از دیسک سرور انجام نشد.'
  );
}

/**
 * نگهداری و بهینه‌سازی رسانه فروشگاه پارس
 *
 * - روی Vercel (با پیکربندی Vercel Blob): تصاویر بهینه‌شده در Blob ذخیره می‌شوند.
 * - در استقرار محلی/سرور اختصاصی: خارج از public/ و Build Output در
 *   <پروژه>/storage/media/<kind>/<yyyy>/<mm>/<uuid>.<ext> ذخیره می‌شوند و
 *   فقط از طریق GET /api/media/[...path] سرو می‌شوند.
 *
 * امنیت و بهینه‌سازی:
 *  - جلوگیری از Path Traversal: بررسی سگمنت‌ها + resolve + startsWith ریشه
 *  - تشخیص MIME واقعی از روی magic bytes (عدم اعتماد به هدر کلاینت)
 *  - حذف متادیتا/EXIF، اصلاح چرخش، تغییر اندازه و تبدیل به WebP با sharp
 *  - نام‌گذاری امن UUID بدون استفاده از نام فایل اصلی کاربر
 */

// ——— ریشهٔ ذخیره‌سازی — قابل تغییر با MEDIA_STORAGE_DIR برای استقرارهای خاص ———
export const MEDIA_ROOT =
  process.env.MEDIA_STORAGE_DIR ?? path.join(process.cwd(), 'storage', 'media');

/** سقف حجم خام هر فایل آپلودی قبل از فشرده‌سازی: ۱۲ مگابایت */
export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

/** MIME برای سرو‌کردن — فقط پسوندهای whitelist پاسخ می‌گیرند */
const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

const EXTENSIONS = new Set(Object.keys(MIME_BY_EXT));

/** الگوی سگمنت امن: فقط حروف/عدد/نقطه/خط تیره/زیرخط — بدون .. و بدون اسلش */
const SAFE_SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

export interface SavedMedia {
  /** مسیر نسبی داخل storage/media — مثل products/2026/11/uuid.webp */
  filePath: string;
  /** نشانی عمومی برای نمایش — /api/media/<filePath> یا نشانی Vercel Blob */
  url: string;
  mime: AllowedImageMime;
  bytes: number;
  width: number;
  height: number;
  originalBytes: number;
  originalMime: AllowedImageMime;
  savingsPercent: number;
  convertedToWebp: boolean;
}

// ——— پوشه‌بندی دسته‌محور ———
// هر نوع محتوا در پوشهٔ خودش ذخیره می‌شود: storage/media/<kind>/<yyyy>/<mm>/<uuid>.<ext>
export const MEDIA_KINDS = [
  'general',
  'products',
  'banners',
  'categories',
  'stories',
  'brand',
  'content',
  'avatars',
] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/** تبدیل امن ورودی کاربر به kind معتبر — مقدار ناشناخته → general */
export function mediaKindFrom(value: unknown): MediaKind {
  if (
    typeof value === 'string' &&
    (MEDIA_KINDS as readonly string[]).includes(value)
  ) {
    return value as MediaKind;
  }
  return 'general';
}

function profileForKind(kind: MediaKind): ImageProfileKey {
  if (kind === 'avatars') return 'avatar';
  return kind;
}

/**
 * ذخیرهٔ یک فایل تصویری آپلودشده — ورودی File از FormData.
 * هر نقض قانون → ApiError با کد VALIDATION (۴۰۰) یا PAYLOAD_TOO_LARGE (۴۱۳).
 * opts.maxBytes: سقف حجم سفارشی (پیش‌فرض MAX_UPLOAD_BYTES = ۱۲MB؛ آواتار کاربر ۶MB)
 */
export async function saveUploadedImage(
  file: File,
  opts?: { maxBytes?: number; kind?: MediaKind; profile?: ImageProfileKey }
): Promise<SavedMedia> {
  const maxBytes = opts?.maxBytes ?? MAX_UPLOAD_BYTES;
  // ۱) سقف حجم فایل خام — قبل از خواندن بایت‌ها
  if (file.size <= 0) {
    throw new ApiError(400, 'VALIDATION', 'فایل خالی است');
  }
  if (file.size > maxBytes) {
    throw new ApiError(
      413,
      'PAYLOAD_TOO_LARGE',
      `حجم فایل بیش از سقف ${Math.floor(maxBytes / (1024 * 1024))} مگابایت است`
    );
  }

  // ۲) خواندن بایت‌ها و تشخیص نوع واقعی (magic bytes — نه MIME ادعایی)
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const sourceMime = sniffImageMime(rawBytes);
  if (!sourceMime) {
    throw new ApiError(
      400,
      'VALIDATION',
      'فقط تصاویر JPEG، PNG، WebP و GIF پذیرفته می‌شود'
    );
  }

  // ۳) فشرده‌سازی، اصلاح چرخش EXIF، حذف متادیتا و تبدیل به WebP با sharp
  const kind = opts?.kind ?? 'general';
  const profile = opts?.profile ?? profileForKind(kind);
  const optimized = await optimizeImageToWebp(rawBytes, sourceMime, profile);

  // ۴) نام‌گذاری امن: UUID تصادفی + پسوند خروجی بهینه‌شده؛ پوشه‌بندی دسته‌محور
  const now = new Date();
  const yyyy = now.getUTCFullYear().toString();
  const mm = (now.getUTCMonth() + 1).toString().padStart(2, '0');
  const fileName = `${randomUUID()}.${optimized.ext}`;
  const blobPath = `${kind}/${yyyy}/${mm}/${fileName}`;

  if (isVercelBlobConfigured()) {
    const token = getBlobToken();
    try {
      const blob = await put(blobPath, optimized.buffer, {
        access: 'public',
        addRandomSuffix: false,
        contentType: optimized.mime,
        cacheControlMaxAge: 31536000,
        ...(token ? { token } : {}),
      });
      return {
        filePath: blob.pathname,
        url: blob.url,
        mime: optimized.mime,
        bytes: optimized.bytes,
        width: optimized.width,
        height: optimized.height,
        originalBytes: optimized.originalBytes,
        originalMime: optimized.originalMime,
        savingsPercent: optimized.savingsPercent,
        convertedToWebp: optimized.convertedToWebp,
      };
    } catch (err) {
      throw mapBlobError(err, 'upload');
    }
  }

  const normalizedRelative = `${kind}/${yyyy}/${mm}/${fileName}`;
  const absolutePath = resolveMediaPath([kind, yyyy, mm, fileName]);

  // ۵) نوشتن — mkdir recursive پس‌وند تاریخ را در صورت نیاز می‌سازد
  try {
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, optimized.buffer);
  } catch (err) {
    throw mapFsError(err, 'upload');
  }

  return {
    filePath: normalizedRelative,
    url: `/api/media/${normalizedRelative}`,
    mime: optimized.mime,
    bytes: optimized.bytes,
    width: optimized.width,
    height: optimized.height,
    originalBytes: optimized.originalBytes,
    originalMime: optimized.originalMime,
    savingsPercent: optimized.savingsPercent,
    convertedToWebp: optimized.convertedToWebp,
  };
}

/**
 * تبدیل امن مسیر درخواست (/api/media/<...>) به مسیر فیزیکی داخل MEDIA_ROOT.
 * هر تلاش خروج از ریشه (Path Traversal) → ApiError 400؛ نبودِ پسوند مجاز → 400.
 */
export function resolveMediaPath(segments: string[]): string {
  if (!Array.isArray(segments) || segments.length === 0 || segments.length > 8) {
    throw new ApiError(400, 'VALIDATION', 'مسیر رسانه نامعتبر است');
  }
  for (const seg of segments) {
    if (!SAFE_SEGMENT_RE.test(seg) || seg === '.' || seg === '..') {
      throw new ApiError(400, 'VALIDATION', 'مسیر رسانه نامعتبر است');
    }
  }
  const resolved = path.resolve(MEDIA_ROOT, ...segments);
  const rootWithSep = MEDIA_ROOT.endsWith(path.sep) ? MEDIA_ROOT : MEDIA_ROOT + path.sep;
  if (!resolved.startsWith(rootWithSep)) {
    throw new ApiError(400, 'VALIDATION', 'مسیر رسانه نامعتبر است');
  }
  const ext = path.extname(resolved).slice(1).toLowerCase();
  if (!EXTENSIONS.has(ext)) {
    throw new ApiError(400, 'VALIDATION', 'نوع فایل رسانه پشتیبانی نمی‌شود');
  }
  return resolved;
}

/** خواندن فایل رسانه برای سرو‌شدن — نبود فایل → 404 */
export async function readMediaFile(absolutePath: string): Promise<Uint8Array> {
  try {
    const buf = await readFile(absolutePath);
    return new Uint8Array(buf);
  } catch {
    throw new ApiError(404, 'NOT_FOUND', 'رسانه پیدا نشد');
  }
}

/** MIME پاسخ بر اساس پسوند امن (فقط پس از resolveMediaPath صدا زده می‌شود) */
export function mediaMimeForExtension(absolutePath: string): string {
  const ext = path.extname(absolutePath).slice(1).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

/** ETag پایدار از محتوا — برای 304 و کش صحیح مرورگر */
export function mediaETag(bytes: Uint8Array): string {
  return `"${createHash('sha1').update(bytes).digest('hex')}"`;
}

// ————————————————————————————————————————————————————————————
// گالری رسانه (درخواست کاربر) — گردآوری و مدیریت تصاویر آپلودشده
// ————————————————————————————————————————————————————————————

/** یک فایل رسانه در گالری */
export interface MediaFile {
  /** نشانی عمومی — /api/media/<kind>/<yyyy>/<mm>/<file> */
  url: string;
  /** مسیر نسبی داخل MEDIA_ROOT */
  filePath: string;
  kind: string;
  mime: string;
  bytes: number;
  /** آخرین تغییر فایل — ISO برای مرتب‌سازی و نمایش */
  mtime: string;
}

/**
 * فهرست همه فایل‌های رسانه از روی دیسک — مرتب بر اساس جدیدترین.
 * ساختار پوشه‌ها: <kind>/<yyyy>/<mm>/<uuid>.<ext> — اسکن بازگشتی با سقف امن.
 */
export async function listMediaFiles(max = 600): Promise<MediaFile[]> {
  if (isVercelBlobConfigured()) {
    const token = getBlobToken();
    const out: MediaFile[] = [];
    let cursor: string | undefined;
    try {
      do {
        const page = await list({
          limit: Math.min(max - out.length, 1000),
          cursor,
          ...(token ? { token } : {}),
        });
        for (const blob of page.blobs) {
          if (out.length >= max) break;
          const ext = path.posix.extname(blob.pathname).slice(1).toLowerCase();
          if (!EXTENSIONS.has(ext)) continue;
          out.push({
            url: blob.url,
            filePath: blob.pathname,
            kind: blob.pathname.split('/')[0] ?? 'general',
            mime: MIME_BY_EXT[ext] ?? 'application/octet-stream',
            bytes: blob.size,
            mtime: blob.uploadedAt.toISOString(),
          });
        }
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor && out.length < max);
    } catch (err) {
      throw mapBlobError(err, 'list');
    }

    out.sort((a, b) => (a.mtime < b.mtime ? 1 : -1));
    return out.slice(0, max);
  }

  const out: MediaFile[] = [];

  async function walk(dir: string, rel: string, depth: number): Promise<void> {
    if (out.length >= max || depth > 5) return;
    // readdir با withFileTypes — خواندن نشده/نبود پوشه → خروجی خالی (گالری خالی)
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => null);
    if (!entries) return;
    for (const e of entries) {
      if (out.length >= max) return;
      if (e.name.startsWith('.')) continue;
      const abs = path.join(dir, e.name);
      const relPath = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        await walk(abs, relPath, depth + 1);
      } else {
        const ext = path.extname(e.name).slice(1).toLowerCase();
        if (!EXTENSIONS.has(ext)) continue;
        let st: Awaited<ReturnType<typeof stat>>;
        try {
          st = await stat(abs);
        } catch {
          continue;
        }
        out.push({
          url: `/api/media/${relPath}`,
          filePath: relPath,
          kind: relPath.split('/')[0] ?? 'general',
          mime: MIME_BY_EXT[ext] ?? 'application/octet-stream',
          bytes: st.size,
          mtime: st.mtime.toISOString(),
        });
      }
    }
  }

  await walk(MEDIA_ROOT, '', 0);
  out.sort((a, b) => (a.mtime < b.mtime ? 1 : -1));
  return out.slice(0, max);
}

/**
 * بررسی ارجاع یک نشانی رسانه در همه بخش‌هایی که URL تصویر ذخیره می‌شود.
 * خروجی: برچسب فارسی بخش‌هایی که این تصویر در آن‌ها در حال استفاده است.
 * (محتوای مارک‌داون وبلاگ، صفحات محتوایی/بلوکی، لوگوهای برند/اسپلش و آواتارها نیز بررسی می‌شوند)
 */
export async function findMediaReferences(url: string): Promise<string[]> {
  const usedIn: string[] = [];

  const [
    productImages,
    categories,
    banners,
    stories,
    badges,
    posts,
    pages,
    avatars,
    brandLogos,
  ] = await Promise.all([
    db.productImage.count({ where: { url } }),
    db.category.count({ where: { imageUrl: url } }),
    db.banner.count({ where: { imageUrl: url } }),
    db.story.count({ where: { OR: [{ thumbUrl: url }, { mediaUrl: url }] } }),
    db.trustBadge.count({ where: { imageUrl: url } }),
    db.post.count({ where: { OR: [{ coverUrl: url }, { content: { contains: url } }] } }),
    db.contentPage.count({
      where: { OR: [{ blocks: { contains: url } }, { body: { contains: url } }] },
    }),
    db.user.count({ where: { avatarUrl: url } }),
    db.setting.count({
      where: { key: { in: ['brand.logoUrl', 'splash.logoUrl'] }, value: url },
    }),
  ]);

  if (productImages > 0) usedIn.push(`تصاویر محصولات (${productImages})`);
  if (categories > 0) usedIn.push(`دسته‌بندی‌ها (${categories})`);
  if (banners > 0) usedIn.push(`بنرها (${banners})`);
  if (stories > 0) usedIn.push(`استوری‌ها (${stories})`);
  if (badges > 0) usedIn.push(`نمادهای اعتماد (${badges})`);
  if (posts > 0) usedIn.push(`وبلاگ (${posts})`);
  if (pages > 0) usedIn.push(`صفحات محتوایی و بلوکی (${pages})`);
  if (avatars > 0) usedIn.push(`تصاویر پروفایل کاربران (${avatars})`);
  if (brandLogos > 0) usedIn.push(`لوگوی برند یا اسپلش (${brandLogos})`);

  return usedIn;
}

/**
 * حذف امن فایل رسانه از دیسک — فقط URLهای داخل /api/media/ با سگمنت‌های
 * امن و پسوند whitelist (همان قانون resolveMediaPath) پذیرفته می‌شوند.
 * اگر تصویر جایی در حال استفاده باشد → ApiError 409 با فهرست بخش‌ها.
 */
export async function deleteMediaFile(url: string): Promise<{ deleted: string }> {
  if (isVercelBlobUrl(url)) {
    if (!isVercelBlobConfigured()) {
      throw new ApiError(500, 'CONFIGURATION', 'پیکربندی Vercel Blob در سرور کامل نیست');
    }
    const refs = await findMediaReferences(url);
    if (refs.length > 0) {
      throw new ApiError(
        409,
        'MEDIA_IN_USE',
        `این تصویر در حال استفاده است: ${refs.join('، ')} — ابتدا آن را از این بخش‌ها حذف کنید`
      );
    }
    try {
      const token = getBlobToken();
      await del(url, token ? { token } : undefined);
    } catch (err) {
      throw mapBlobError(err, 'delete');
    }
    return { deleted: url };
  }

  const PREFIX = '/api/media/';
  if (!url.startsWith(PREFIX)) {
    throw new ApiError(400, 'VALIDATION', 'نشانی رسانه نامعتبر است');
  }
  const segments = url.slice(PREFIX.length).split('/').filter(Boolean);
  // resolveMediaPath همان گاردهای path-traversal و پسوند را اجرا می‌کند
  const absolutePath = resolveMediaPath(segments);

  // مسیر resolved باید دقیقاً همان مسیر ساخته‌شده از سگمنت‌ها باشد
  if (path.resolve(absolutePath) !== path.resolve(MEDIA_ROOT, ...segments)) {
    throw new ApiError(400, 'VALIDATION', 'نشانی رسانه نامعتبر است');
  }

  const refs = await findMediaReferences(url);
  if (refs.length > 0) {
    throw new ApiError(
      409,
      'MEDIA_IN_USE',
      `این تصویر در حال استفاده است: ${refs.join('، ')} — ابتدا آن را از این بخش‌ها حذف کنید`
    );
  }

  try {
    await unlink(absolutePath);
  } catch (err) {
    if ((err as { code?: string } | null)?.code === 'ENOENT') {
      throw new ApiError(404, 'NOT_FOUND', 'فایل روی دیسک پیدا نشد');
    }
    throw mapFsError(err, 'delete');
  }
  return { deleted: url };
}
