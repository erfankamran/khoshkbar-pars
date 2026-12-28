import { normalizePersian } from '@/lib/fa';

/**
 * تولید خودکار اسلاگ لاتین معتبر از روی عنوان فارسی یا انگلیسی
 *
 * خروجی همیشه مطابق الگوی zod سمت سرور است:
 *   /^[a-z0-9]+(?:-[a-z0-9]+)*$/  (حداکثر ۶۴ کاراکتر)
 *
 * - واژگان پرکاربرد فروشگاه خشکبار/آجیل/روغن با املای طبیعی نگاشت می‌شوند.
 * - سایر واژه‌های فارسی با جدول آوایی استاندارد به حروف لاتین تبدیل می‌شوند.
 */

const WORD_MAP: Record<string, string> = {
  پسته: 'pistachio',
  اکبری: 'akbari',
  احمداقایی: 'ahmad-aghaei',
  فندقی: 'fandoghi',
  کله: 'kalleh',
  قوچی: 'ghouchi',
  بادام: 'almond',
  هندی: 'cashew',
  زمینی: 'peanut',
  شیرین: 'sweet',
  تلخ: 'bitter',
  درختی: 'tree',
  مغز: 'kernel',
  گردو: 'walnut',
  فندق: 'hazelnut',
  تخمه: 'seeds',
  کدو: 'pumpkin',
  افتابگردان: 'sunflower',
  هندوانه: 'watermelon',
  ژاپنی: 'japanese',
  کشمش: 'raisin',
  مویز: 'maviz',
  زرد: 'yellow',
  سبز: 'green',
  پلویی: 'poloei',
  زعفران: 'saffron',
  زعفرانی: 'saffron',
  نمکی: 'salted',
  بو: 'roasted',
  داده: 'roasted',
  برشته: 'roasted',
  تفت: 'roasted',
  خام: 'raw',
  تازه: 'fresh',
  درجه: 'grade',
  ممتاز: 'premium',
  اعلا: 'select',
  ارگانیک: 'organic',
  طبیعی: 'natural',
  خرما: 'dates',
  انجیر: 'fig',
  خشک: 'dried',
  خشکبار: 'dried-fruits',
  اجیل: 'nuts',
  آجیل: 'nuts',
  مخلوط: 'mix',
  چهارمغز: 'four-nuts',
  توت: 'mulberry',
  البالو: 'cherry',
  زغال: 'cranberry',
  اخته: 'cornel',
  قیسی: 'apricot',
  برگه: 'slices',
  هلو: 'peach',
  الو: 'plum',
  عناب: 'jujube',
  زرشک: 'barberry',
  سنجد: 'oleaster',
  نخودچی: 'chickpea',
  شکلات: 'chocolate',
  شکلاتی: 'chocolate',
  عسل: 'honey',
  عسلی: 'honey',
  روغن: 'oil',
  زیتون: 'olive',
  کنجد: 'sesame',
  ارده: 'tahini',
  شیره: 'syrup',
  انگور: 'grape',
  کرچک: 'castor',
  سیاهدانه: 'black-seed',
  نارگیل: 'coconut',
  بنفشه: 'violet',
  گل: 'flower',
  سرخ: 'rose',
  گلاب: 'rosewater',
  دمنوش: 'herbal-tea',
  چای: 'tea',
  هل: 'cardamom',
  دارچین: 'cinnamon',
  زنجبیل: 'ginger',
  پک: 'pack',
  بسته: 'pack',
  کادویی: 'gift',
  هدیه: 'gift',
  هدایای: 'gifts',
  سازمانی: 'corporate',
  عمده: 'wholesale',
  کیلو: 'kg',
  گرم: 'g',
  طلایی: 'gold',
  سیاه: 'black',
  سفید: 'white',
  درمانی: 'therapeutic',
  خوراکی: 'edible',
  فروشگاه: 'shop',
  پارس: 'pars',
  و: 'and',
  با: 'with',
};

const CHAR_MAP: Record<string, string> = {
  ا: 'a',
  آ: 'a',
  أ: 'a',
  إ: 'e',
  ء: '',
  ئ: 'y',
  ؤ: 'o',
  ب: 'b',
  پ: 'p',
  ت: 't',
  ث: 's',
  ج: 'j',
  چ: 'ch',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'z',
  ر: 'r',
  ز: 'z',
  ژ: 'zh',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'z',
  ط: 't',
  ظ: 'z',
  ع: 'a',
  غ: 'gh',
  ف: 'f',
  ق: 'gh',
  ک: 'k',
  گ: 'g',
  ل: 'l',
  م: 'm',
  ن: 'n',
  و: 'o',
  ه: 'h',
  ة: 'h',
  ی: 'i',
  ي: 'i',
  ى: 'i',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function transliterateToken(token: string): string {
  const mapped = WORD_MAP[token];
  if (mapped) return mapped;

  let out = '';
  for (const ch of token) {
    if (/[a-z0-9]/.test(ch)) {
      out += ch;
    } else if (ch in CHAR_MAP) {
      out += CHAR_MAP[ch];
    }
  }
  return out;
}

/**
 * تبدیل عنوان فارسی یا لاتین به اسلاگ URL امن (حداکثر ۶۴ کاراکتر).
 * مثال: «پسته اکبری زعفرانی» → "pistachio-akbari-saffron"
 */
export function transliterateFaToSlug(raw: string, maxLength = 64): string {
  const normalized = normalizePersian(raw)
    .toLowerCase()
    .replace(/[\u200c\u200d]/g, ' ')
    .replace(/[^\p{L}\p{N}\s-]+/gu, ' ')
    .trim();

  if (!normalized) return '';

  const tokens = normalized
    .split(/[\s-]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const latinParts = tokens
    .map(transliterateToken)
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (!latinParts) return '';
  if (latinParts.length <= maxLength) return latinParts;
  // برش تمیز روی مرز خط تیره در صورت امکان
  const sliced = latinParts.slice(0, maxLength);
  const lastDash = sliced.lastIndexOf('-');
  return (lastDash >= 12 ? sliced.slice(0, lastDash) : sliced).replace(/-+$/g, '');
}
