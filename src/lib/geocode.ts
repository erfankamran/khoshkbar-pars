import { apiGet } from '@/lib/api-client';

export interface GeocodeAddress {
  lat: number;
  lng: number;
  displayName: string;
  province: string;
  city: string;
  fullAddress: string;
  postalCode?: string;
}

/** تبدیل مختصات پین نقشه به نشانی فارسی (استان، شهر، خیابان، کد پستی) */
export function reverseGeocode(lat: number, lng: number): Promise<GeocodeAddress> {
  const qs = new URLSearchParams({
    lat: lat.toFixed(6),
    lng: lng.toFixed(6),
  });
  return apiGet<GeocodeAddress>(`/api/geocode?${qs.toString()}`);
}

/** جستجوی نام خیابان، محله یا شهر روی نقشه ایران */
export async function searchGeocode(query: string): Promise<GeocodeAddress[]> {
  const qs = new URLSearchParams({ q: query.trim() });
  const data = await apiGet<{ results: GeocodeAddress[] }>(`/api/geocode?${qs.toString()}`);
  return data.results;
}
