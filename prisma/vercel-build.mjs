import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

const dbUrl = (
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DIRECT_URL ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  process.env.POSTGRES_URL ||
  ''
).trim();

if (!dbUrl || (!dbUrl.startsWith('postgresql://') && !dbUrl.startsWith('postgres://'))) {
  console.log('[vercel-build] No PostgreSQL DATABASE_URL found — skipping db push & seed.');
  process.exit(0);
}

console.log('[vercel-build] Syncing Prisma schema with PostgreSQL...');
execSync('npx --no-install prisma db push --skip-generate', {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: dbUrl },
});

const db = new PrismaClient({ datasourceUrl: dbUrl });
try {
  const [productCount, userCount] = await Promise.all([
    db.product.count(),
    db.user.count(),
  ]);
  if (productCount === 0 && userCount === 0) {
    console.log('[vercel-build] Empty database detected — seeding initial store data...');
    const seedEnv = { ...process.env, DATABASE_URL: dbUrl };
    execSync('npx --no-install tsx prisma/seed.ts', { stdio: 'inherit', env: seedEnv });
    execSync('npx --no-install tsx prisma/seed-blog.ts', { stdio: 'inherit', env: seedEnv });
  } else {
    console.log(
      `[vercel-build] Database already populated (${productCount} products, ${userCount} users) — skipping base seed.`
    );
  }
  console.log('[vercel-build] Checking for new catalog products (create-if-missing)...');
  execSync('npx --no-install tsx prisma/seed-extra-products.ts', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: dbUrl },
  });
} finally {
  await db.$disconnect();
}
