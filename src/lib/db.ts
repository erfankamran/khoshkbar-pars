import { PrismaClient } from '@prisma/client'

/**
 * اتصال مرکزی دیتابیس فروشگاه پارس (PostgreSQL / Neon)
 *
 * ترتیب اولویت متغیر محیطی:
 * 1. DATABASE_URL
 * 2. POSTGRES_PRISMA_URL
 * 3. POSTGRES_URL
 *
 * نمونهٔ PrismaClient روی globalThis کش می‌شود تا در محیط توسعه (reload)
 * و در توابع serverless روی Vercel، اتصال اضافه ساخته نشود.
 * اگر هنوز آدرس PostgreSQL تنظیم نشده باشد (مثلاً پیش‌نمایش بدون DB)،
 * یک نسخهٔ جایگزین بی‌خطر (mock) برگردانده می‌شود تا سرور کرش نکند.
 */

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

function resolveDatabaseUrl(): string | undefined {
  const raw = (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL
  )?.trim()
  if (raw && (raw.startsWith('postgresql://') || raw.startsWith('postgres://'))) {
    return raw
  }
  return undefined
}

function createMockDb(): PrismaClient {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    findFirstOrThrow: async () => {
      throw new Error('[db] دیتابیس متصل نیست (mock mode)')
    },
    findUniqueOrThrow: async () => {
      throw new Error('[db] دیتابیس متصل نیست (mock mode)')
    },
    count: async () => 0,
    groupBy: async () => [],
    aggregate: async () => ({ _count: 0, _sum: {}, _avg: {}, _min: {}, _max: {} }),
    create: async (d: { data?: unknown }) => d?.data ?? {},
    createMany: async (d: { data?: unknown[] }) => ({
      count: Array.isArray(d?.data) ? d.data.length : 0,
    }),
    createManyAndReturn: async (d: { data?: unknown[] }) =>
      Array.isArray(d?.data) ? d.data : [],
    update: async (d: { data?: unknown }) => d?.data ?? {},
    upsert: async (d: { create?: unknown }) => d?.create ?? {},
    delete: async () => ({}),
    deleteMany: async () => ({ count: 0 }),
    updateMany: async () => ({ count: 0 }),
  }

  const proxy = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '$transaction') {
          return async (arg: unknown) => {
            if (typeof arg === 'function') return arg(proxy)
            if (Array.isArray(arg)) return Promise.all(arg)
            return []
          }
        }
        if (prop === '$queryRaw' || prop === '$queryRawUnsafe') {
          return async () => []
        }
        if (prop === '$executeRaw' || prop === '$executeRawUnsafe') {
          return async () => 0
        }
        if (prop === '$connect' || prop === '$disconnect') {
          return async () => undefined
        }
        return noOp
      },
    }
  )
  return proxy as unknown as PrismaClient
}

function createPrismaClient(): PrismaClient {
  const resolvedUrl = resolveDatabaseUrl()
  if (!resolvedUrl) {
    console.warn('[db] PostgreSQL DATABASE_URL not configured — using fallback mock')
    return createMockDb()
  }
  process.env.DATABASE_URL = resolvedUrl
  try {
    return new PrismaClient({
      datasourceUrl: resolvedUrl,
      // لاگ کوئری فقط در توسعه یا با PRISMA_LOG_QUERIES=1 (روش اندازه‌گیری
      // scripts/measure-queries.sh). در تولید خاموش تا stdout تحت فشار نماند.
      log:
        process.env.NODE_ENV === 'production' && process.env.PRISMA_LOG_QUERIES !== '1'
          ? []
          : ['query'],
    })
  } catch {
    console.warn('[db] Database not connected — using fallback mock')
    return createMockDb()
  }
}

export const db = globalForPrisma.prisma ?? createPrismaClient()

// کش singleton در محیط توسعه و توابع warm serverless
globalForPrisma.prisma = db
