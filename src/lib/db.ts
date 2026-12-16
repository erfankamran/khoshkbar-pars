import { PrismaClient } from '@prisma/client'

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
    count: async () => 0,
    groupBy: async () => [],
    aggregate: async () => ({ _count: 0, _sum: {}, _avg: {}, _min: {}, _max: {} }),
    create: async (d: { data?: unknown }) => d?.data ?? {},
    update: async (d: { data?: unknown }) => d?.data ?? {},
    upsert: async (d: { create?: unknown }) => d?.create ?? {},
    delete: async () => ({}),
    deleteMany: async () => ({ count: 0 }),
    updateMany: async () => ({ count: 0 }),
  }
  return new Proxy({}, {
    get: (_target, prop) =>
      prop === '$transaction'
        ? async (arg: unknown) => (typeof arg === 'function' ? arg(createMockDb()) : [])
        : prop === '$queryRaw' || prop === '$executeRaw'
          ? async () => []
          : noOp,
  }) as unknown as PrismaClient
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

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
