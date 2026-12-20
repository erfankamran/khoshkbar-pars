/**
 * افزودن محصولات و دسته‌بندی‌های جدید به‌صورت ایمن و idempotent
 *
 * - اگر محصولی با همان slug از قبل وجود داشته باشد، دست نمی‌خورد.
 * - اگر دسته‌های جدید (corporate-gifts، therapeutic-oils، edible-oils) وجود نداشته باشند، ساخته می‌شوند.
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

// وزن/حجم بطری‌های روغن درمانی (ضریب نسبت به بطری ۵۰۰ گرمی در basePriceKg)
const OIL_WEIGHTS = [
  { g: 100, f: 0.25 },
  { g: 250, f: 0.56 },
  { g: 500, f: 1.0 },
];

// وزن/حجم بطری‌های روغن خوراکی (ضریب نسبت به بطری ۱ کیلویی در basePriceKg)
const COOKING_OIL_WEIGHTS = [
  { g: 250, f: 0.3 },
  { g: 500, f: 0.56 },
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
  {
    slug: 'therapeutic-oils',
    title: 'روغن‌های درمانی',
    imageUrl: '/images/products/sweet-almond-oil.webp',
    description: 'روغن‌های فرابکر و کلدپرس طبیعی برای سلامتی، مراقبت از پوست و مو و مصارف سنتی',
  },
  {
    slug: 'edible-oils',
    title: 'روغن‌های خوراکی',
    imageUrl: '/images/products/olive-oil-extra-virgin.webp',
    description: 'روغن‌های خوراکی فرابکر و طبیعی مناسب آشپزی سالم، پخت‌وپز و سالاد',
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
  // ── روغن‌های درمانی (فرابکر و کلدپرس) ──
  {
    slug: 'sweet-almond-oil',
    title: 'روغن بادام شیرین فرابکر',
    category: 'therapeutic-oils',
    basePriceKg: 1_280_000,
    discountPercent: 10,
    salesCount: 310,
    ratingAvg: 4.8,
    ratingCount: 64,
    isSuggested: true,
    shortDescription: 'کلدپرس خالص از بادام شیرین ایرانی — نرم‌کننده و تقویت‌کننده پوست، مو و ماساژ',
    description:
      'روغن بادام شیرین فرابکر تهیه شده به روش پرس سرد بدون حرارت و بدون هیچ افزودنی شیمیایی؛ سرشار از ویتامین E، مناسب مراقبت روزانه از پوست خشک، ماساژ نوزاد و تقویت ساقه مو.',
    attributes: [
      { k: 'روش استخراج', v: 'پرس سرد (کلدپرس)' },
      { k: 'کاربرد', v: 'پوست، مو و ماساژ' },
      { k: 'خلوص', v: '۱۰۰٪ طبیعی بدون افزودنی' },
    ],
    weights: OIL_WEIGHTS,
  },
  {
    slug: 'black-seed-oil',
    title: 'روغن سیاه‌دانه خالص کلدپرس',
    category: 'therapeutic-oils',
    basePriceKg: 1_650_000,
    salesCount: 425,
    ratingAvg: 4.9,
    ratingCount: 92,
    isSuggested: true,
    shortDescription: 'روغن سیاه‌دانه تازه و معطر — مناسب تقویت ایمنی، تسکین درد مفاصل و مراقبت مو',
    description:
      'روغن خالص سیاه‌دانه ایرانی استخراج‌شده با دستگاه پرس سرد با حفظ کامل ترکیبات مؤثره و عطر تند طبیعی؛ پرکاربرد در طب سنتی برای تسکین موضعی دردهای مفصلی، تقویت ریشه مو و افزایش انرژی.',
    attributes: [
      { k: 'روش استخراج', v: 'پرس سرد (کلدپرس)' },
      { k: 'کاربرد', v: 'موضعی، مفاصل و تقویت مو' },
      { k: 'خلوص', v: '۱۰۰٪ خالص و تصفیه‌نشده' },
    ],
    weights: OIL_WEIGHTS,
  },
  {
    slug: 'walnut-oil',
    title: 'روغن گردو فرابکر تویسرکان',
    category: 'therapeutic-oils',
    basePriceKg: 1_850_000,
    discountPercent: 8,
    salesCount: 240,
    ratingAvg: 4.7,
    ratingCount: 51,
    shortDescription: 'سرشار از امگا ۳ — استخراج‌شده از مغز گردوی تازه تویسرکان',
    description:
      'روغن گردوی فرابکر با رنگ کهربایی روشن و طعم ملایم مغزی، تهیه شده از مغز گردوی مرغوب تویسرکان؛ مناسب مصارف خوراکی سرد روی سالاد، حمایت از سلامت قلب و مغز و تغذیه پوست.',
    attributes: [
      { k: 'منشأ مغز', v: 'تویسرکان، همدان' },
      { k: 'روش استخراج', v: 'پرس سرد (کلدپرس)' },
      { k: 'ویژگی', v: 'غنی از امگا ۳ و آنتی‌اکسیدان' },
    ],
    weights: OIL_WEIGHTS,
  },
  {
    slug: 'pistachio-oil',
    title: 'روغن پسته فرابکر رفسنجان',
    category: 'therapeutic-oils',
    basePriceKg: 2_600_000,
    salesCount: 195,
    ratingAvg: 4.9,
    ratingCount: 47,
    isSuggested: true,
    shortDescription: 'روغن لوکس زمردین با عطر دلپذیر پسته — مناسب پوست، مو و آشپزی سالم',
    description:
      'روغن فرابکر پسته تهیه شده از مغز پسته سبز رفسنجان با رنگ سبز-طلایی طبیعی و عطر اصیل؛ آبرسان عمیق پوست و تقویت‌کننده درخشندگی مو و همچنین طعم‌دهنده‌ای خاص برای دسرها و سالادها.',
    attributes: [
      { k: 'منشأ مغز', v: 'رفسنجان، کرمان' },
      { k: 'روش استخراج', v: 'پرس سرد (کلدپرس)' },
      { k: 'کاربرد', v: 'پوست، مو و خوراکی سرد' },
    ],
    weights: OIL_WEIGHTS,
  },
  {
    slug: 'pumpkin-seed-oil',
    title: 'روغن تخمه کدو خالص',
    category: 'therapeutic-oils',
    basePriceKg: 1_520_000,
    discountPercent: 12,
    salesCount: 275,
    ratingAvg: 4.8,
    ratingCount: 58,
    shortDescription: 'رنگ سبز تیره اصیل و غنی از روی و منیزیم — عالی برای سلامت مو و پروستات',
    description:
      'روغن تخمه کدو سبز کلدپرس با بافت غلیظ، رنگ سبز زمردی تیره و طعم طبیعی مغزی؛ سرشار از زینک، امگا ۶ و ویتامین‌های محلول در چربی برای تقویت رشد مو و مصرف تغذیه‌ای سرد.',
    attributes: [
      { k: 'روش استخراج', v: 'پرس سرد (کلدپرس)' },
      { k: 'ترکیبات شاخص', v: 'روی (زینک) و منیزیم' },
      { k: 'کاربرد', v: 'تقویت مو و تغذیه سالم' },
    ],
    weights: OIL_WEIGHTS,
  },
  // ── روغن‌های خوراکی (آشپزی، پخت‌وپز و سالاد) ──
  {
    slug: 'olive-oil-extra-virgin',
    title: 'روغن زیتون فرابکر رودبار',
    category: 'edible-oils',
    basePriceKg: 1_450_000,
    discountPercent: 10,
    salesCount: 520,
    ratingAvg: 4.9,
    ratingCount: 112,
    isSuggested: true,
    shortDescription: 'فرابکر و تصفیه‌نشده از باغ‌های رودبار — عطر اصیل برای سالاد و پخت‌وپز ملایم',
    description:
      'روغن زیتون فرابکر برداشت اول باغ‌های رودبار با اسیدیته پایین، رنگ طلایی-سبز طبیعی و عطر تازه؛ انتخابی سالم و اصیل برای سالاد، صبحانه، تفت ملایم و آشپزی مدیترانه‌ای.',
    attributes: [
      { k: 'منشأ', v: 'رودبار، گیلان' },
      { k: 'روش استخراج', v: 'پرس سرد (فرابکر)' },
      { k: 'کاربرد', v: 'سالاد، صبحانه و پخت ملایم' },
    ],
    weights: COOKING_OIL_WEIGHTS,
  },
  {
    slug: 'sesame-oil-ardekan',
    title: 'روغن کنجد فرابکر اردکان',
    category: 'edible-oils',
    basePriceKg: 980_000,
    discountPercent: 8,
    salesCount: 460,
    ratingAvg: 4.8,
    ratingCount: 96,
    isSuggested: true,
    shortDescription: 'مقاوم در برابر حرارت با طعم لطیف کنجد — عالی برای آشپزی روزانه و سرخ‌کردنی ملایم',
    description:
      'روغن کنجد طلایی تهیه شده از دانه کنجد مرغوب اردکان یزد به روش سنتی پرس سرد بدون مواد افزودنی؛ غنی از آنتی‌اکسیدان‌های طبیعی و مناسب پخت‌وپز، برنج و سالاد.',
    attributes: [
      { k: 'منشأ', v: 'اردکان، یزد' },
      { k: 'روش استخراج', v: 'پرس سرد (فرابکر)' },
      { k: 'کاربرد', v: 'پخت‌وپز، تفت و سالاد' },
    ],
    weights: COOKING_OIL_WEIGHTS,
  },
  {
    slug: 'hazelnut-oil-culinary',
    title: 'روغن فندق خوراکی کلدپرس',
    category: 'edible-oils',
    basePriceKg: 2_200_000,
    salesCount: 185,
    ratingAvg: 4.8,
    ratingCount: 43,
    shortDescription: 'عطر دلپذیر فندق برشته — گزینه‌ای خاص برای سالاد، شیرینی‌پزی و سس‌های سالم',
    description:
      'روغن خوراکی فندق فرابکر تهیه شده از مغز فندق تازه و مرغوب ایرانی؛ با نقطه دود مناسب و طعم مغزی ملایم برای پخت کیک و شیرینی سالم، سس سالاد و تزیین غذاهای گرم.',
    attributes: [
      { k: 'روش استخراج', v: 'پرس سرد (کلدپرس)' },
      { k: 'طعم و عطر', v: 'فندق برشته ملایم' },
      { k: 'کاربرد', v: 'سالاد، شیرینی‌پزی و آشپزی' },
    ],
    weights: COOKING_OIL_WEIGHTS,
  },
  {
    slug: 'canola-oil-natural',
    title: 'روغن کلزا تصفیه‌نشده خالص',
    category: 'edible-oils',
    basePriceKg: 680_000,
    discountPercent: 10,
    salesCount: 390,
    ratingAvg: 4.7,
    ratingCount: 74,
    shortDescription: 'سبک و کم‌چربی‌های اشباع — انتخابی اقتصادی و سالم برای آشپزی روزمره',
    description:
      'روغن کلزا خالص کلدپرس با رنگ زرد روشن، بافت سبک و طعم خنثی؛ سرشار از چربی‌های غیراشباع مفید و امگا ۳ و ۶، مناسب مصرف روزانه در پخت‌وپز و تفت غذا.',
    attributes: [
      { k: 'روش استخراج', v: 'پرس سرد طبیعی' },
      { k: 'طعم', v: 'خنثی و سبک' },
      { k: 'کاربرد', v: 'پخت‌وپز و مصرف روزمره' },
    ],
    weights: COOKING_OIL_WEIGHTS,
  },
  {
    slug: 'avocado-oil-virgin',
    title: 'روغن آووکادو فرابکر خوراکی',
    category: 'edible-oils',
    basePriceKg: 1_950_000,
    salesCount: 225,
    ratingAvg: 4.9,
    ratingCount: 54,
    isSuggested: true,
    shortDescription: 'نقطه دود بسیار بالا و بافت لطیف — ایده‌آل برای گریل، سرخ‌کردن سالم و سالاد',
    description:
      'روغن فرابکر آووکادو با رنگ سبز-طلایی شفاف و ارزش غذایی بالا؛ سرشار از چربی‌های تک‌غیراشباع مفید برای قلب، بسیار مقاوم در برابر حرارت بالا و مناسب رژیم‌های سالم و کتوژنیک.',
    attributes: [
      { k: 'روش استخراج', v: 'پرس سرد (فرابکر)' },
      { k: 'مقاومت حرارتی', v: 'نقطه دود بالا' },
      { k: 'کاربرد', v: 'گریل، پخت‌وپز و سالاد' },
    ],
    weights: COOKING_OIL_WEIGHTS,
  },
];

async function run() {
  const db = new PrismaClient();
  try {
    // ۱) اطمینان از وجود دسته‌بندی‌های جدید (هدایای سازمانی، روغن‌های درمانی، روغن‌های خوراکی)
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
