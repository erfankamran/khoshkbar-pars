import type { Metadata } from 'sharp';
import { ApiError } from '@/server/lib/api';

/**
 * موتور بهینه‌سازی، تغییر اندازه و تبدیل تصاویر به WebP
 *
 * ویژگی‌ها:
 * - تشخیص نوع واقعی فایل از روی magic bytes (بدون اعتماد به MIME ادعایی کلاینت)
 * - اصلاح خودکار چرخش EXIF (عکس‌های موبایل کج ذخیره نمی‌شوند)
 * - حذف خودکار متادیتا/GPS برای کاهش حجم و حفظ حریم خصوصی
 * - تغییر اندازه هوشمند بدون بزرگ‌نمایی مصنوعی (withoutEnlargement)
 * - تبدیل تصاویر ثابت (JPEG/PNG/WebP/GIF) به WebP با حفظ شفافیت (alpha)
 * - حفظ انیمیشن GIFهای متحرک (تبدیل به WebP متحرک یا حفظ GIF در صورت کوچک‌تر بودن)
 * - جلوگیری از کاهش کیفیت مجدد: اگر فایل ورودی خودش WebP بهینه است، دست‌نخورده می‌ماند
 * - محافظت در برابر decompression bomb با limitInputPixels
 * - بارگذاری تنبل sharp: اگر کتابخانه نیتیو روی میزبان در دسترس نباشد، فایل
 *   اعتبارسنجی‌شده با magic bytes به‌صورت امن ذخیره می‌شود تا آپلود ۵۰۰ نشود.
 */

export const ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIMES)[number];

export type ImageExt = 'webp' | 'gif' | 'jpg' | 'png';

/** سقف ابعاد پیکسلی ورودی برای جلوگیری از مصرف بیش‌ازحد حافظه (۴۰ مگاپیکسل) */
const MAX_INPUT_PIXELS = 40_000_000;

const EXT_BY_MIME: Record<AllowedImageMime, ImageExt> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

type SharpFactory = typeof import('sharp')['default'];
let sharpLoader: Promise<SharpFactory | null> | null = null;

/** بارگذاری تنبل sharp — در صورت نبود باینری نیتیو روی سرور، null برمی‌گرداند */
async function loadSharp(): Promise<SharpFactory | null> {
  if (!sharpLoader) {
    sharpLoader = import('sharp')
      .then((mod) => {
        const fn = mod.default ?? (mod as unknown as SharpFactory);
        return typeof fn === 'function' ? fn : null;
      })
      .catch((err) => {
        console.error('[image-optimizer] sharp unavailable, using validated original:', err);
        return null;
      });
  }
  return sharpLoader;
}

export interface ImageProfile {
  maxWidth: number;
  maxHeight: number;
  quality: number;
  alphaQuality: number;
  fit: 'inside' | 'cover';
}

/** پروفایل فشرده‌سازی و ابعاد مناسب برای هر بخش فروشگاه */
export const IMAGE_PROFILES = {
  products: { maxWidth: 1400, maxHeight: 1400, quality: 82, alphaQuality: 85, fit: 'inside' },
  banners: { maxWidth: 1920, maxHeight: 1080, quality: 82, alphaQuality: 85, fit: 'inside' },
  categories: { maxWidth: 800, maxHeight: 800, quality: 82, alphaQuality: 88, fit: 'inside' },
  stories: { maxWidth: 1080, maxHeight: 1920, quality: 80, alphaQuality: 85, fit: 'inside' },
  brand: { maxWidth: 800, maxHeight: 800, quality: 88, alphaQuality: 92, fit: 'inside' },
  content: { maxWidth: 1600, maxHeight: 1600, quality: 82, alphaQuality: 85, fit: 'inside' },
  general: { maxWidth: 1600, maxHeight: 1600, quality: 82, alphaQuality: 85, fit: 'inside' },
  avatar: { maxWidth: 512, maxHeight: 512, quality: 82, alphaQuality: 85, fit: 'cover' },
} as const satisfies Record<string, ImageProfile>;

export type ImageProfileKey = keyof typeof IMAGE_PROFILES;

export interface OptimizedImageResult {
  buffer: Buffer;
  mime: AllowedImageMime;
  ext: ImageExt;
  bytes: number;
  width: number;
  height: number;
  originalBytes: number;
  originalMime: AllowedImageMime;
  savingsPercent: number;
  convertedToWebp: boolean;
}

/**
 * تشخیص نوع واقعی تصویر از روی magic bytes.
 * فایل‌های جعلی یا فرمت‌های ناامن (مثل SVG) رد می‌شوند.
 */
export function sniffImageMime(bytes: Uint8Array): AllowedImageMime | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // GIF: GIF87a | GIF89a
  const head6 = String.fromCharCode(
    bytes[0],
    bytes[1],
    bytes[2],
    bytes[3],
    bytes[4],
    bytes[5]
  );
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  const head4 = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const mid4 = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (head4 === 'RIFF' && mid4 === 'WEBP') {
    return 'image/webp';
  }

  return null;
}

function calcSavingsPercent(originalBytes: number, finalBytes: number): number {
  if (originalBytes <= 0 || finalBytes >= originalBytes) return 0;
  return Math.round(((originalBytes - finalBytes) / originalBytes) * 100);
}

function toSafeImageBuffer(input: Buffer | Uint8Array): Buffer {
  return Buffer.isBuffer(input) ? input : Buffer.from(input);
}

function originalResult(
  sourceBuffer: Buffer,
  sourceMime: AllowedImageMime,
  width = 0,
  height = 0
): OptimizedImageResult {
  return {
    buffer: sourceBuffer,
    mime: sourceMime,
    ext: EXT_BY_MIME[sourceMime],
    bytes: sourceBuffer.byteLength,
    width,
    height,
    originalBytes: sourceBuffer.byteLength,
    originalMime: sourceMime,
    savingsPercent: 0,
    convertedToWebp: false,
  };
}

/**
 * بهینه‌سازی و تبدیل تصویر ورودی به WebP طبق پروفایل مشخص‌شده.
 * در صورت خرابی فایل تصویر، `ApiError(400, 'VALIDATION', ...)` پرتاب می‌شود.
 */
export async function optimizeImageToWebp(
  input: Buffer | Uint8Array,
  sourceMime: AllowedImageMime,
  profileKey: ImageProfileKey = 'general'
): Promise<OptimizedImageResult> {
  const sourceBuffer = toSafeImageBuffer(input);
  const originalBytes = sourceBuffer.byteLength;
  const profile = IMAGE_PROFILES[profileKey];

  const sharp = await loadSharp();
  if (!sharp) {
    return originalResult(sourceBuffer, sourceMime);
  }

  let meta: Metadata;
  try {
    meta = await sharp(sourceBuffer, {
      animated: sourceMime === 'image/gif' || sourceMime === 'image/webp',
      limitInputPixels: MAX_INPUT_PIXELS,
    }).metadata();
  } catch (err) {
    console.warn('[image-optimizer] metadata read failed:', err);
    throw new ApiError(400, 'VALIDATION', 'فایل تصویر خراب یا ناخوانا است');
  }

  const isAnimated = (meta.pages ?? 1) > 1;
  const srcWidth = meta.width ?? 0;
  const srcHeight = meta.height ?? 0;

  if (srcWidth <= 0 || srcHeight <= 0) {
    throw new ApiError(400, 'VALIDATION', 'ابعاد تصویر معتبر نیست');
  }

  // ————— GIF/WebP متحرک: حفظ انیمیشن با تلاش برای فشرده‌سازی WebP متحرک —————
  if (isAnimated) {
    try {
      const encoded = await sharp(sourceBuffer, {
        animated: true,
        limitInputPixels: MAX_INPUT_PIXELS,
      })
        .resize({
          width: profile.maxWidth,
          height: profile.maxHeight,
          fit: profile.fit,
          position: 'centre',
          withoutEnlargement: true,
        })
        .webp({
          quality: profile.quality,
          effort: 3,
        })
        .toBuffer({ resolveWithObject: true });

      const useOriginal =
        sourceMime === 'image/gif' && encoded.data.byteLength >= originalBytes;

      if (useOriginal) {
        return originalResult(sourceBuffer, sourceMime, srcWidth, meta.pageHeight ?? srcHeight);
      }

      return {
        buffer: encoded.data,
        mime: 'image/webp',
        ext: 'webp',
        bytes: encoded.data.byteLength,
        width: encoded.info.width,
        height: encoded.info.height,
        originalBytes,
        originalMime: sourceMime,
        savingsPercent: calcSavingsPercent(originalBytes, encoded.data.byteLength),
        convertedToWebp: sourceMime !== 'image/webp',
      };
    } catch (err) {
      // اگر انکود انیمیشن خطا داد، فایل معتبر اولیه حفظ می‌شود
      console.warn('[image-optimizer] animated encode failed, keeping original:', err);
      return originalResult(sourceBuffer, sourceMime, srcWidth, meta.pageHeight ?? srcHeight);
    }
  }

  // ————— تصویر ثابت: چرخش خودکار EXIF، حذف متادیتا، تغییر اندازه و تبدیل به WebP —————
  try {
    const encoded = await sharp(sourceBuffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
    })
      .rotate()
      .resize({
        width: profile.maxWidth,
        height: profile.maxHeight,
        fit: profile.fit,
        position: 'centre',
        withoutEnlargement: true,
      })
      .webp({
        quality: profile.quality,
        alphaQuality: profile.alphaQuality,
        effort: 4,
        smartSubsample: true,
      })
      .toBuffer({ resolveWithObject: true });

    // اگر ورودی از قبل WebP بوده، در محدوده ابعاد مجاز است و خروجی جدید بزرگ‌تر شده،
    // همان فایل اولیه را نگه می‌داریم تا هم حجم بالا نرود و هم افت کیفیت مضاعف نشود.
    const fitsTarget =
      srcWidth <= profile.maxWidth &&
      srcHeight <= profile.maxHeight &&
      (profile.fit === 'inside' || srcWidth === srcHeight);
    if (sourceMime === 'image/webp' && fitsTarget && encoded.data.byteLength >= originalBytes) {
      return originalResult(sourceBuffer, sourceMime, srcWidth, srcHeight);
    }

    return {
      buffer: encoded.data,
      mime: 'image/webp',
      ext: 'webp',
      bytes: encoded.data.byteLength,
      width: encoded.info.width,
      height: encoded.info.height,
      originalBytes,
      originalMime: sourceMime,
      savingsPercent: calcSavingsPercent(originalBytes, encoded.data.byteLength),
      convertedToWebp: sourceMime !== 'image/webp',
    };
  } catch (err) {
    // اگر تصویر معتبر بود ولی انکود WebP در محیط سرور خطا داد، نسخه اصلی معتبر ذخیره می‌شود
    console.warn('[image-optimizer] webp encode failed, keeping validated original:', err);
    return originalResult(sourceBuffer, sourceMime, srcWidth, srcHeight);
  }
}
