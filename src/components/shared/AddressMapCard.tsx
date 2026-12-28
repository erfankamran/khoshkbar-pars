'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, LocateFixed, MapPin, RefreshCw, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { MapPicker } from '@/components/admin/MapPicker';
import { reverseGeocode, searchGeocode, type GeocodeAddress } from '@/lib/geocode';

/**
 * کارت انتخاب آدرس از روی نقشه (مشترک بین تسویه حساب و دفترچه آدرس)
 *
 * امکانات:
 * - جستجوی نام خیابان/محله/شهر روی نقشه ایران (Nominatim فارسی)
 * - انتخاب موقعیت فعلی با GPS دستگاه
 * - تبدیل خودکار مختصات پین به استان، شهر، نشانی کامل و کد پستی
 * - دکمه دریافت مجدد نشانی از روی پین فعلی
 */

export function AddressMapCard({
  latitude,
  longitude,
  onCoordsChange,
  onAddressResolved,
  ariaLabel = 'نقشه انتخاب موقعیت دقیق تحویل سفارش',
}: {
  latitude: string;
  longitude: string;
  onCoordsChange: (lat: string, lng: string) => void;
  onAddressResolved: (addr: GeocodeAddress) => void;
  ariaLabel?: string;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeocodeAddress[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);

  const reqSeq = useRef(0);
  const onAddressResolvedRef = useRef(onAddressResolved);
  useEffect(() => {
    onAddressResolvedRef.current = onAddressResolved;
  }, [onAddressResolved]);

  const hasCoords =
    latitude !== '' &&
    longitude !== '' &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude));

  const resolveCoords = useCallback(async (latNum: number, lngNum: number) => {
    const seq = ++reqSeq.current;
    setResolving(true);
    try {
      const addr = await reverseGeocode(latNum, lngNum);
      if (seq !== reqSeq.current) return;
      onAddressResolvedRef.current(addr);
      if (addr.fullAddress || addr.city) {
        toast.success('نشانی از روی نقشه یافت و تکمیل شد — در صورت نیاز ویرایش کنید');
      }
    } catch {
      if (seq !== reqSeq.current) return;
      toast.error('یافتن خودکار نشانی ناموفق بود — می‌توانید متن نشانی را دستی وارد کنید');
    } finally {
      if (seq === reqSeq.current) setResolving(false);
    }
  }, []);

  const handleMapChange = (lat: string, lng: string) => {
    onCoordsChange(lat, lng);
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
      void resolveCoords(latNum, lngNum);
    }
  };

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      toast.error('حداقل ۲ حرف از نام شهر یا خیابان را بنویسید');
      return;
    }
    setSearching(true);
    setSearchOpen(true);
    try {
      const list = await searchGeocode(q);
      setResults(list);
      if (list.length === 0) {
        toast.info('موردی پیدا نشد — عبارت ساده‌تری مثل نام محله یا شهر را امتحان کنید');
      }
    } catch {
      setResults([]);
      toast.error('جستجو در نقشه انجام نشد — دوباره تلاش کنید');
    } finally {
      setSearching(false);
    }
  };

  const pickSearchResult = (item: GeocodeAddress) => {
    const latStr = item.lat.toFixed(6);
    const lngStr = item.lng.toFixed(6);
    onCoordsChange(latStr, lngStr);
    onAddressResolvedRef.current(item);
    setSearchQuery('');
    setResults([]);
    setSearchOpen(false);
    toast.success('موقعیت روی نقشه انتخاب و نشانی تکمیل شد');
  };

  const locateMe = () => {
    if (!navigator.geolocation) {
      toast.error('مرورگر شما از موقعیت‌یابی پشتیبانی نمی‌کند');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const latStr = pos.coords.latitude.toFixed(6);
        const lngStr = pos.coords.longitude.toFixed(6);
        onCoordsChange(latStr, lngStr);
        void resolveCoords(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setLocating(false);
        toast.error('دسترسی به موقعیت ممکن نشد — روی نقشه جستجو یا پین را جابه‌جا کنید');
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  };

  return (
    <div className="rounded-2xl border border-cream-200 bg-white p-3 shadow-card">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-[11px] font-black text-ink-700">
          <MapPin className="h-3.5 w-3.5 text-brand-600" aria-hidden />
          انتخاب و جستجوی آدرس روی نقشه
        </p>
        <button
          type="button"
          onClick={locateMe}
          disabled={locating}
          className="flex h-8 shrink-0 items-center gap-1 rounded-xl bg-brand-50 px-2.5 text-[10.5px] font-black text-brand-700 transition-transform active:scale-95 disabled:opacity-60"
        >
          {locating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <LocateFixed className="h-3.5 w-3.5" aria-hidden />
          )}
          موقعیت من
        </button>
      </div>

      {/* ——— جستجوی مکان/خیابان روی نقشه ——— */}
      <div className="relative mb-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) {
                  setResults([]);
                  setSearchOpen(false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSearch();
                }
              }}
              placeholder="جستجوی شهر، محله یا خیابان…"
              className="h-9 w-full rounded-xl border border-cream-200 bg-cream-50/70 pr-3 pl-8 text-[12px] font-bold text-ink-900 outline-none transition-colors placeholder:font-normal placeholder:text-ink-400 focus:border-brand-400 focus:bg-white"
              enterKeyHint="search"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="پاک کردن جستجو"
                onClick={() => {
                  setSearchQuery('');
                  setResults([]);
                  setSearchOpen(false);
                }}
                className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full p-0.5 text-ink-400 hover:bg-cream-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleSearch()}
            disabled={searching}
            className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-brand-500 px-3 text-[11px] font-black text-white transition-transform active:scale-95 disabled:opacity-60"
            aria-label="جستجو روی نقشه"
          >
            {searching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Search className="h-3.5 w-3.5" aria-hidden />
            )}
            یافتن
          </button>
        </div>

        {searchOpen && results.length > 0 && (
          <ul
            role="listbox"
            aria-label="نتایج جستجو روی نقشه"
            className="absolute inset-x-0 top-10 z-[500] max-h-48 overflow-y-auto rounded-xl border border-cream-200 bg-white shadow-float"
          >
            {results.map((item, idx) => (
              <li
                key={`${item.lat}-${item.lng}-${idx}`}
                className="border-b border-cream-100 last:border-b-0"
              >
                <button
                  type="button"
                  onClick={() => pickSearchResult(item)}
                  className="flex w-full items-start gap-2 px-3 py-2 text-right transition-colors hover:bg-brand-50/70"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11.5px] font-bold text-ink-900">
                      {item.fullAddress || item.city || item.displayName}
                    </span>
                    <span className="block truncate text-[10px] text-ink-400">
                      {item.displayName}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ——— نقشه تعاملی Leaflet ——— */}
      <MapPicker
        lat={latitude}
        lng={longitude}
        onChange={handleMapChange}
        ariaLabel={ariaLabel}
      />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        {resolving ? (
          <p className="flex items-center gap-1.5 text-[10.5px] font-bold text-brand-700">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            در حال یافتن نشانی از روی نقشه…
          </p>
        ) : hasCoords ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold text-brand-700">
              موقعیت ثبت شد
            </span>
            <button
              type="button"
              onClick={() => void resolveCoords(Number(latitude), Number(longitude))}
              className="flex items-center gap-1 rounded-lg bg-cream-100 px-2 py-0.5 text-[10px] font-bold text-ink-600 hover:bg-cream-200"
            >
              <RefreshCw className="h-2.5 w-2.5" aria-hidden />
              تکمیل نشانی
            </button>
            <button
              type="button"
              onClick={() => onCoordsChange('', '')}
              className="text-[10px] font-black text-red-500"
            >
              حذف پین
            </button>
          </div>
        ) : (
          <p className="text-[10px] leading-4 text-ink-400">
            روی نقشه بزنید یا مارکر را بکشید تا نشانی خودکار پر شود
          </p>
        )}
      </div>
    </div>
  );
}
