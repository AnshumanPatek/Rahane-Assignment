# syntax=docker/dockerfile:1
# OptionLens API. Build from the repo root:  docker build -f apps/api/Dockerfile .

FROM node:24-alpine AS base
# openssl: required by Prisma's schema engine (migrations) on Alpine.
RUN apk add --no-cache openssl
WORKDIR /app

# ---- all dependencies (to build) ----
FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
RUN npm ci --workspace apps/api --include-workspace-root

# ---- compile ----
FROM deps AS build
COPY tsconfig.base.json ./
COPY apps/api apps/api
RUN cd apps/api && npx prisma generate && npx nest build

# ---- production dependencies only ----
FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
RUN npm ci --workspace apps/api --omit=dev && npm cache clean --force

# ---- runtime ----
FROM base AS runtime
ENV NODE_ENV=production \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    PORT=4000 \
    SAMPLE_CHAIN_PATH=/app/sample-data/nifty-2026-12-29.csv
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/package.json ./package.json
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/docker-entrypoint.sh apps/api/
COPY apps/api/prisma apps/api/prisma
COPY --from=build /app/apps/api/dist apps/api/dist
COPY sample-data sample-data
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["sh", "./docker-entrypoint.sh"]
