import { NextResponse, type NextRequest } from 'next/server';
import { toEnDigits } from '@/lib/fa';

export const dynamic = 'force-dynamic';

/**
 * پروکسی سبک Nominatim (OpenStreetMap) برای:
 *  - GET /api/geocode?lat=35.6892&lng=51.389  → تبدیل مختصات به نشانی فارسی
 *  - GET /api/geocode?q=تهران+ولیعصر          → جستجوی آدرس در ایران
 *
 * چرا سمت سرور؟
 *  - ارسال User-Agent استاندارد طبق سیاست Nominatim (مرورگر اجازه تغییر ندارد)
 *  - کش کوتاه‌مدت در حافظه برای کاهش درخواست تکراری
 *  - بدون نیاز به API Key یا محدودیت تحریم
 */

interface NominatimAddress {
  province?: string;
  state?: string;
  county?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  suburb?: string;
  city_district?: string;
  district?: string;
  neighbourhood?: string;
  quarter?: string;
  road?: string;
  pedestrian?: string;
  footway?: string;
  residential?: string;
  house_number?: string;
  postcode?: string;
}

interface NominatimItem {
  lat: string;
  lon: string;
  display_name?: string;
  address?: NominatimAddress;
}

export interface GeocodeResultDTO {
  lat: number;
  lng: number;
  displayName: string;
  province: string;
  city: string;
  fullAddress: string;
  postalCode?: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { expiresAt: number; data: unknown }>();

function getCached<T>(key: string): T | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.data as T;
}

function setCached(key: string, data: unknown) {
  if (cache.size > 300) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
}

function normalizeProvince(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/^استان\s+/u, '').trim();
}

function parseAddress(item: NominatimItem): GeocodeResultDTO {
  const a = item.address ?? {};
  const province = normalizeProvince(a.province || a.state);
  const city = (
    a.city ||
    a.town ||
    a.village ||
    a.municipality ||
    a.county?.replace(/^شهرستان\s+/u, '') ||
    ''
  ).trim();

  const parts = [
    a.city_district || a.district,
    a.suburb || a.neighbourhood || a.quarter,
    a.road || a.pedestrian || a.residential || a.footway,
    a.house_number ? `پلاک ${a.house_number}` : undefined,
  ]
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p));

  const uniqueParts = Array.from(new Set(parts));
  const fullAddress =
    uniqueParts.join('، ') ||
    (item.display_name
      ? item.display_name
          .split(',')
          .slice(0, 3)
          .map((s) => s.trim())
          .filter(Boolean)
          .join('، ')
      : '');

  const rawPostal = a.postcode ? toEnDigits(a.postcode).replace(/\D/g, '') : '';
  const postalCode = rawPostal.length === 10 ? rawPostal : undefined;

  return {
    lat: Number(item.lat),
    lng: Number(item.lon),
    displayName: item.display_name ?? fullAddress,
    province,
    city,
    fullAddress,
    ...(postalCode ? { postalCode } : {}),
  };
}

async function fetchNominatim(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'KhoshkbarParsShop/1.0 (+https://khoshkbar-pars.vercel.app)',
        Accept: 'application/json',
        'Accept-Language': 'fa,en;q=0.5',
      },
      cache: 'no-store',
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');
  const query = searchParams.get('q')?.trim();

  // ——— حالت ۱: Reverse Geocoding (پیدا کردن نشانی از روی مختصات پین) ———
  if (latParam !== null && lngParam !== null) {
    const lat = Number(latParam);
    const lng = Number(lngParam);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION', message: 'مختصات جغرافیایی نامعتبر است' } },
        { status: 400 }
      );
    }

    const cacheKey = `rev:${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = getCached<GeocodeResultDTO>(cacheKey);
    if (cached) return NextResponse.json({ ok: true, data: cached });

    try {
      const url = new URL('https://nominatim.openstreetmap.org/reverse');
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('lat', lat.toFixed(6));
      url.searchParams.set('lon', lng.toFixed(6));
      url.searchParams.set('zoom', '18');
      url.searchParams.set('addressdetails', '1');
      url.searchParams.set('accept-language', 'fa');

      const res = await fetchNominatim(url.toString());
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, error: { code: 'UPSTREAM', message: 'دریافت نشانی از نقشه ناموفق بود' } },
          { status: 502 }
        );
      }
      const raw = (await res.json()) as NominatimItem;
      const data = parseAddress({ ...raw, lat: String(lat), lon: String(lng) });
      setCached(cacheKey, data);
      return NextResponse.json({ ok: true, data });
    } catch {
      return NextResponse.json(
        { ok: false, error: { code: 'UPSTREAM', message: 'ارتباط با سرویس نقشه برقرار نشد' } },
        { status: 502 }
      );
    }
  }

  // ——— حالت ۲: Forward Geocoding (جستجوی آدرس روی نقشه) ———
  if (query !== undefined) {
    if (query.length < 2 || query.length > 120) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION', message: 'عبارت جستجو باید بین ۲ تا ۱۲۰ کاراکتر باشد' } },
        { status: 400 }
      );
    }

    const cacheKey = `search:${query.toLowerCase()}`;
    const cached = getCached<{ results: GeocodeResultDTO[] }>(cacheKey);
    if (cached) return NextResponse.json({ ok: true, data: cached });

    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('q', query);
      url.searchParams.set('countrycodes', 'ir');
      url.searchParams.set('addressdetails', '1');
      url.searchParams.set('limit', '5');
      url.searchParams.set('accept-language', 'fa');

      const res = await fetchNominatim(url.toString());
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, error: { code: 'UPSTREAM', message: 'جستجو در نقشه ناموفق بود' } },
          { status: 502 }
        );
      }
      const list = (await res.json()) as NominatimItem[];
      const data = {
        results: (Array.isArray(list) ? list : [])
          .filter((item) => Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon)))
          .map(parseAddress),
      };
      setCached(cacheKey, data);
      return NextResponse.json({ ok: true, data });
    } catch {
      return NextResponse.json(
        { ok: false, error: { code: 'UPSTREAM', message: 'ارتباط با سرویس نقشه برقرار نشد' } },
        { status: 502 }
      );
    }
  }

  return NextResponse.json(
    { ok: false, error: { code: 'VALIDATION', message: 'پارامترهای lat/lng یا q الزامی است' } },
    { status: 400 }
  );
}
