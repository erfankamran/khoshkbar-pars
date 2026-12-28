import type { NextConfig } from "next";

// ——— کلید وضعیت توسعه/دمو — منبع: .env (NEXT_PUBLIC_DEV_MODE) ———
// در زمان بیلد خوانده و داخل باندل سرور و کلاینت قفل می‌شود؛ یعنی تغییر
// true/false = ویرایش .env + کامیت + بیلد پلتفرم. وقتی false باشد کلیدهای
// کد مادر اصلاً داخل باندل قرار نمی‌گیرند (مسیر آزمایشی به‌کلی حذف می‌شود).
const DEV_MODE = process.env.NEXT_PUBLIC_DEV_MODE === "true";

// ——— شناسه یکتای کش برای هر پوش/دیپلوی ———
// روی Vercel با هر کامیت گیتهاب یا Redeploy مقدار جدید تولید می‌شود تا
// کش Service Worker، مرورگر و کش سرور (unstable_cache) به‌صورت خودکار باطل شوند.
const RAW_COMMIT = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || "").slice(0, 8);
const RAW_DEPLOY = (process.env.VERCEL_DEPLOYMENT_ID || "").replace(/^dpl_/, "").slice(0, 10);
const BUILD_CACHE_ID = (
  process.env.NEXT_PUBLIC_APP_BUILD_ID ||
  [RAW_COMMIT, RAW_DEPLOY].filter(Boolean).join("-") ||
  (process.env.NODE_ENV === "production" ? `v${Math.floor(Date.now() / 60000)}` : "dev")
).replace(/[^a-zA-Z0-9_-]/g, "");

const nextConfig: NextConfig = {
  // ——— متغیرهای درون‌بندی‌شدهٔ باندل (منبع: .env) ———
  // فقط مقادیر «عمومی» (کدهای نمایشی OTP و شناسه غیرحساس بیلد) اینجا inline می‌شوند؛ اسرار
  // (AUTH_SECRET / VAPID_*) هرگز از این مسیر عبور نمی‌کنند تا به کلاینت نشت نکنند.
  env: {
    NEXT_PUBLIC_DEV_MODE: DEV_MODE ? "true" : "false",
    NEXT_PUBLIC_APP_BUILD_ID: BUILD_CACHE_ID,
    ...(DEV_MODE
      ? {
          OTP_MASTER_CODE: process.env.OTP_MASTER_CODE || "123456",
          OTP_DEV_CODE_EXPOSE: "1",
          NEXT_PUBLIC_OTP_MASTER_CODE: process.env.NEXT_PUBLIC_OTP_MASTER_CODE || "123456",
        }
      : {}),
  },
  // خطاهای تایپ باید بیلد را بشکنند (typecheck در CI هم اجرا می‌شود)
  typescript: {
    ignoreBuildErrors: false,
  },
  // کتابخانه نیتیو sharp نباید درون باندل webpack/turbopack فشرده شود
  serverExternalPackages: ['sharp'],
  // double-render توسعه‌ای مثل تولید — کشف کامپوننت‌های ناخالص
  reactStrictMode: true,
  // حذف هدر اطلاعاتی x-powered-by
  poweredByHeader: false,
  // ——— هاست‌های مجاز برای منابع dev (فقط development؛ در build اثری ندارد) ———
  // پیش‌نمایش پلتفرم از دامنهٔ *.space-z.ai به سرور dev پروکسی می‌کند؛ Next.js
  // به‌طور پیش‌فرض درخواست‌های بین‌دامنه به /_next/* (CSS/JS) را با 403 می‌بندد
  // و صفحه سفید می‌شود. این خط همان دامنه‌ها را مجاز می‌کند (الگوی * فقط
  // زیردامنه‌ها را می‌گیرد).
  allowedDevOrigins: ["**.space-z.ai", "**.run.app"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.public.blob.vercel-storage.com",
      },
      {
        protocol: "https",
        hostname: "**.blob.vercel-storage.com",
      },
    ],
  },
  experimental: {
    // درخت‌هیزن بهتر آیکون‌ها و انیمیشن‌ها در سرعت کامپایل dev
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  // جلوگیری از کش‌شدن فایل Service Worker در مرورگر و CDN تا پاک‌سازی کش
  // کاربران بلافاصله اعمال شود.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
