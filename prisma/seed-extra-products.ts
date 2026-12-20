/**
 * افزودن ۱۰ محصول جدید به‌صورت ایمن و idempotent
 *
 * - اگر محصولی با همان slug از قبل وجود داشته باشد، دست نمی‌خورد.
 * - اگر دسته «هدایای سازمانی» (corporate-gifts) وجود نداشته باشد، ساخته می‌شود.
 * - در دیپلوی خودکار Vercel (prisma/vercel-build.mjs) اجرا می‌شود تا محصولات
 *   جدید روی دیتابیس‌های موجود Neon هم بدون حذف یا بازنویسی داده‌ها اضافه شوند.
 */
import { PrismaClient } from '@prisma/client';
import { normalizePersian } from '../src/lib/fa';

interface ExtraProductSeed {
  slug: string;
  title: string;
  category: string;
  basePriceKg: number;
  shortDescription: string;
  description: string;
  attributes: Array<{ k: string; v: string }>;
  discountPercent?: number;
  salesCount: number;
  ratingAvg: number;
  ratingCount: number;
  isSuggested?: boolean;
  weights?: Array<{ g: number; f: number }>;
}

const DEFAULT_WEIGHTS = [
  { g: 250, f: 0.28 },
  { g: 500, f: 0.52 },
  { g: 750, f: 0.77 },
  { g: 1000, f: 1.0 },
];

const GIFT_WEIGHTS = [
  { g: 500, f: 0.6 },
  { g: 1000, f: 1.0 },
];

const roundK = (n: number) => Math.round(n / 1000) * 1000;

export const EXTRA_CATEGORIES = [
  {
    slug: 'corporate-gifts',
    title: 'هدایای سازمانی',
    imageUrl: '/images/products/gift-box-premium.webp',
    description: 'پک‌ها و سبدهای هدیه لوکس مناسب شرکت‌ها، عید نوروز و شب یلدا',
  },
];

export const EXTRA_PRODUCTS: ExtraProductSeed[] = [
  {
    slug: 'cashew-roasted',
    title: 'بادام هندی بو داده ممتاز',
    category: 'mixed-nuts',
    basePriceKg: 2_450_000,
    discountPercent: 10,
    salesCount: 620,
    ratingAvg: 4.8,
    ratingCount: 118,
    isSuggested: true,
    shortDescription: 'درشت و ترد، بو داده ملایم با نمک دریایی کم — کیفیت صادراتی',
    description:
      'بادام هندی کامل و درشت (گرید W240) تازه بو داده در کارگاه پارس با حداقل نمک و بدون روغن افزوده؛ بافت کره‌ای و طعم شیرین ملایم.',
    attributes: [
      { k: 'درجه', v: 'ممتاز (W240)' },
      { k: 'طعم', v: 'بو داده با نمک کم' },
      { k: 'بافت', v: 'ترد و کره‌ای' },
    ],
  },
  {
    slug: 'pistachio-kernel-green',
    title: 'مغز پسته سبز دوپوست قزوین',
    category: 'pistachio',
    basePriceKg: 3_200_000,
    salesCount: 380,
    ratingAvg: 4.9,
    ratingCount: 84,
    isSuggested: true,
    shortDescription: 'مغز پسته سبز پررنگ و معطر — عالی برای شیرینی، باقلوا و پذیرایی',
    description:
      'مغز پسته دوپوست‌شده قزوین با رنگ سبز طبیعی و عطر ماندگار، دست‌چین و یکدست؛ انتخاب اول قنادها و دوست‌داران دسرهای سنتی.',
    attributes: [
      { k: 'رنگ', v: 'سبز پررنگ طبیعی' },
      { k: 'پرداخت', v: 'دوپوست تمیز' },
      { k: 'منشأ', v: 'قزوین' },
    ],
  },
  {
    slug: 'sunflower-seed-roasted',
    title: 'تخمه آفتابگردان سنقری بو داده',
    category: 'seeds-kernels',
    basePriceKg: 480_000,
    discountPercent: 12,
    salesCount: 540,
    ratingAvg: 4.6,
    ratingCount: 95,
    shortDescription: 'درشت و پرمغز، تازه بو داده با نمک متعادل',
    description:
      'تخمه آفتابگردان دورسفید سنقر با دانه درشت و پوسته نازک؛ بو داده تازه بدون مواد افزودنی برای دورهمی‌ها و میان‌وعده سالم.',
    attributes: [
      { k: 'نوع', v: 'دورسفید سنقری' },
      { k: 'طعم', v: 'نمکی ملایم' },
      { k: 'منشأ', v: 'سنقر، کرمانشاه' },
    ],
  },
  {
    slug: 'dried-kiwi',
    title: 'چیپس کیوی خشک طبیعی',
    category: 'dried-fruit',
    basePriceKg: 1_150_000,
    discountPercent: 15,
    salesCount: 295,
    ratingAvg: 4.5,
    ratingCount: 62,
    isSuggested: true,
    shortDescription: 'اسلایس‌های خوش‌رنگ کیوی شمال — خشک‌شده بدون شکر افزوده',
    description:
      'کیوی تازه باغ‌های شمال که با هوای گرم ملایم اسلایس و خشک شده است؛ طعم ترش و شیرین طبیعی، سرشار از ویتامین C و فیبر.',
    attributes: [
      { k: 'شکر افزوده', v: 'ندارد' },
      { k: 'طعم', v: 'ترش و شیرین' },
      { k: 'منشأ', v: 'مازندران' },
    ],
  },
  {
    slug: 'dried-barberry-puff',
    title: 'زرشک پفکی ممتاز قاینات',
    category: 'dried-fruit',
    basePriceKg: 1_350_000,
    salesCount: 410,
    ratingAvg: 4.8,
    ratingCount: 109,
    shortDescription: 'درشت، پفکی و یاقوتی — خشک‌شده در سایه بدون دانه',
    description:
      'زرشک پفکی تازه و خوش‌رنگ قاینات که به‌صورت سنتی در سایه خشک شده تا رنگ یاقوتی و عطر ترش طبیعی خود را کاملاً حفظ کند.',
    attributes: [
      { k: 'نوع', v: 'پفکی سایه‌خشک' },
      { k: 'رنگ', v: 'قرمز یاقوتی' },
      { k: 'منشأ', v: 'قاینات، خراسان جنوبی' },
    ],
  },
  {
    slug: 'gift-box-classic',
    title: 'پک هدیه کلاسیک پارس',
    category: 'corporate-gifts',
    basePriceKg: 1_650_000,
    salesCount: 210,
    ratingAvg: 4.7,
    ratingCount: 48,
    shortDescription: 'جعبه هدیه شکیل با ترکیب پسته، بادام، گردو و کشمش ممتاز',
    description:
      'پک هدیه کلاسیک در جعبه مقوایی مقاوم با طراحی پارسی؛ گزینه‌ای اقتصادی و آبرومند برای هدیه به همکاران، مشتریان و عزیزان.',
    attributes: [
      { k: 'بسته‌بندی', v: 'جعبه هدیه کلاسیک' },
      { k: 'محتویات', v: 'پسته، بادام، گردو و کشمش' },
      { k: 'مناسب', v: 'هدیه سازمانی و مناسبتی' },
    ],
    weights: GIFT_WEIGHTS,
  },
  {
    slug: 'gift-box-premium',
    title: 'پک هدیه لوکس پارس',
    category: 'corporate-gifts',
    basePriceKg: 2_850_000,
    discountPercent: 10,
    salesCount: 340,
    ratingAvg: 4.9,
    ratingCount: 77,
    isSuggested: true,
    shortDescription: 'جعبه هدیه لوکس با آجیل ممتاز، پسته اکبری، بادام هندی و فندق',
    description:
      'جعبه هدیه VIP با تقسیم‌بندی چوبی/کلاسیک شامل برگزیده‌ترین مغزهای فصل؛ آماده ارسال همراه با کارت پیام اختصاصی.',
    attributes: [
      { k: 'بسته‌بندی', v: 'جعبه لوکس VIP' },
      { k: 'محتویات', v: 'آجیل ممتاز و مغزهای صادراتی' },
      { k: 'مناسب', v: 'هدایای مدیریتی و شرکتی' },
    ],
    weights: GIFT_WEIGHTS,
  },
  {
    slug: 'gift-basket-luxury',
    title: 'سبد هدیه مجلل پارس',
    category: 'corporate-gifts',
    basePriceKg: 4_200_000,
    salesCount: 160,
    ratingAvg: 4.9,
    ratingCount: 39,
    shortDescription: 'سبد دست‌بافت پرملات با خشکبار ممتاز، خرما و آجیل مخلوط',
    description:
      'سبد هدیه مجلل مناسب پذیرایی رسمی و هدایای ویژه؛ شامل پسته اکبری، بادام هندی، مغز گردو، انجیر استهبان، برگه زردآلو و خرمای پیارم.',
    attributes: [
      { k: 'بسته‌بندی', v: 'سبد دست‌بافت مجلل' },
      { k: 'تنوع', v: '۶ تا ۸ قلم ممتاز' },
      { k: 'مناسب', v: 'مناسبت‌های خاص و سازمانی' },
    ],
    weights: GIFT_WEIGHTS,
  },
  {
    slug: 'gift-pack-nowruz',
    title: 'پک هدیه نوروزی پارس',
    category: 'corporate-gifts',
    basePriceKg: 2_450_000,
    discountPercent: 8,
    salesCount: 430,
    ratingAvg: 4.8,
    ratingCount: 91,
    isSuggested: true,
    shortDescription: 'پک ویژه عید نوروز با آجیل شیرین و شور تازه بو داده',
    description:
      'مجموعه ویژه نوروزی با بسته‌بندی بهاری و محافظ تازگی؛ ترکیب متعادل پسته، بادام، فندق، تخمه کدو و میوه خشک برای سفره هفت‌سین.',
    attributes: [
      { k: 'مناسبت', v: 'ویژه عید نوروز' },
      { k: 'محتویات', v: 'آجیل عید و میوه خشک' },
      { k: 'امکان سفارش', v: 'تکی و عمده سازمانی' },
    ],
    weights: GIFT_WEIGHTS,
  },
  {
    slug: 'gift-pack-yalda',
    title: 'پک هدیه شب یلدا پارس',
    category: 'corporate-gifts',
    basePriceKg: 2_150_000,
    discountPercent: 10,
    salesCount: 390,
    ratingAvg: 4.8,
    ratingCount: 83,
    shortDescription: 'پک سنتی شب یلدا شامل آجیل چهارمغز، کشمش، توت خشک و تخمه',
    description:
      'پک اختصاصی شب چله با طراحی سنتی ایرانی؛ ترکیب خوش‌طعم پسته خندان، بادام، فندق، گردو، توت خشک و کشمش سبز ملایر.',
    attributes: [
      { k: 'مناسبت', v: 'ویژه شب یلدا' },
      { k: 'محتویات', v: 'آجیل شب یلدا و خشکبار سنتی' },
      { k: 'تازگی', v: 'بسته‌بندی روز ارسال' },
    ],
    weights: GIFT_WEIGHTS,
  },
];

async function run() {
  const db = new PrismaClient();
  try {
    // ۱) اطمینان از وجود دسته «هدایای سازمانی»
    for (const c of EXTRA_CATEGORIES) {
      const existingCat = await db.category.findUnique({ where: { slug: c.slug }, select: { id: true } });
      if (!existingCat) {
        const count = await db.category.count();
        await db.category.create({
          data: { ...c, sortOrder: count, isActive: true },
        });
        console.log(`+ دسته جدید اضافه شد: ${c.title} (${c.slug})`);
      }
    }

    const categories = await db.category.findMany({ select: { id: true, slug: true, title: true } });
    const catBySlug = new Map(categories.map((c) => [c.slug, c]));

    // ۲) افزودن محصولات جدید (فقط اگر slug موجود نباشد)
    let createdCount = 0;
    let skippedCount = 0;

    for (const p of EXTRA_PRODUCTS) {
      const existing = await db.product.findUnique({ where: { slug: p.slug }, select: { id: true } });
      if (existing) {
        skippedCount++;
        continue;
      }
      const cat = catBySlug.get(p.category);
      if (!cat) {
        console.warn(`! دسته‌بندی یافت نشد: ${p.category} (برای ${p.slug})`);
        continue;
      }

      const searchText = normalizePersian(
        [
          p.title,
          p.shortDescription,
          p.description,
          p.attributes.map((a) => `${a.k} ${a.v}`).join(' '),
          cat.title,
          p.slug.replace(/-/g, ' '),
        ]
          .filter(Boolean)
          .join(' ')
      );

      const ratingCount = p.ratingCount;
      const ratingSum = Math.round(p.ratingAvg * ratingCount);

      const product = await db.product.create({
        data: {
          slug: p.slug,
          title: p.title,
          categoryId: cat.id,
          shortDescription: p.shortDescription,
          description: p.description,
          attributes: JSON.stringify(p.attributes),
          searchText,
          salesCount: p.salesCount,
          ratingCount,
          ratingSum,
          isSuggested: p.isSuggested ?? false,
          isActive: true,
        },
      });

      await db.productImage.create({
        data: {
          productId: product.id,
          url: `/images/products/${p.slug}.webp`,
          alt: p.title,
          sortOrder: 0,
        },
      });

      const weights = p.weights ?? DEFAULT_WEIGHTS;
      for (const w of weights) {
        const price = roundK(p.basePriceKg * w.f);
        const compareAt =
          p.discountPercent && p.discountPercent > 0
            ? roundK(price * (1 + p.discountPercent / 100))
            : null;
        await db.productVariant.create({
          data: {
            productId: product.id,
            weightGrams: w.g,
            priceToman: price,
            compareAtPriceToman: compareAt,
            sku: `PARS-${p.slug.toUpperCase().replace(/-/g, '')}-${w.g}`,
            stock: 20 + ((p.salesCount + w.g) % 30),
            isActive: true,
          },
        });
      }

      createdCount++;
      console.log(`+ محصول اضافه شد: ${p.title} (${p.slug})`);
    }

    console.log(`✓ نتیجه محصولات جدید: ${createdCount} اضافه شد، ${skippedCount} از قبل موجود بود.`);
  } finally {
    await db.$disconnect();
  }
}

// فقط وقتی مستقیماً اجرا شود run() صدا زده می‌شود
if (process.argv[1]?.includes('seed-extra-products')) {
  run().catch((e) => {
    console.error('SEED EXTRA PRODUCTS FAILED:', e);
    process.exit(1);
  });
}
