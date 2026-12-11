import { defineConfig } from 'prisma/config';

// DATABASE_URL is optional here so `prisma generate` works at Docker build time without a
// database. Migrate commands need it and fail with a clear error if it is missing.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
