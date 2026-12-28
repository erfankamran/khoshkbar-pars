'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * پیگیری باز شدن کیبورد مجازی موبایل با `visualViewport`
 *
 * وقتی کیبورد بالا می‌آید:
 *  - ارتفاع باقی‌مانده قابل مشاهده (`keyboardOffset`) محاسبه می‌شود تا فرم
 *    فضای اسکرول کافی در پایین داشته باشد و فیلد/دکمه اصلی پشت کیبورد پنهان نشود.
 *  - با `onFieldFocus` فیلد فعال پس از انیمیشن کیبورد با نرمی در مرکز دید قرار می‌گیرد.
 */
export function useKeyboardViewport() {
  const [keyboardInset, setKeyboardInset] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;

    const update = () => {
      const diff = window.innerHeight - vv.height - vv.offsetTop;
      // فقط اختلاف‌های معنادار (> 100px) نشانه بالا آمدن کیبورد مجازی است
      setKeyboardInset(diff > 100 ? Math.round(diff) : 0);
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  const scrollFieldIntoView = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    // مکث کوتاه تا انیمیشن باز شدن کیبورد موبایل کامل شود
    window.setTimeout(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 180);
  }, []);

  return { keyboardInset, scrollFieldIntoView };
}
