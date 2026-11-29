# syntax=docker/dockerfile:1

FROM node:26-alpine AS builder
WORKDIR /app

RUN npm install -g pnpm@12.24.0

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
RUN if [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile; else pnpm install; fi

COPY tsconfig.json tsconfig.server.json vite.config.ts vitest.config.ts index.html ./
COPY src ./src
COPY public ./public

RUN pnpm run build

FROM node:26-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3458
ENV DATA_FILE=/app/data/maintenance.json

RUN npm install -g pnpm@12.24.0

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
RUN if [ -f pnpm-lock.yaml ]; then pnpm install --prod --frozen-lockfile; else pnpm install --prod; fi \
  && pnpm store prune || true

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public

RUN mkdir -p /app/data

EXPOSE 3458

CMD ["node", "dist/server/index.js"]
