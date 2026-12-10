# syntax=docker/dockerfile:1.7
# Multi-stage image shared by the API and the analytics worker.

FROM node:24-alpine AS base
WORKDIR /app
# Prisma's query engine links against OpenSSL 3.
RUN apk add --no-cache openssl

# ---- Build: full dependency tree + TypeScript compilation ------------------------------------
FROM base AS build
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ---- Runtime: production dependencies + compiled JavaScript only ----------------------------
FROM base AS runtime
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY docker-entrypoint.sh ./
USER node
EXPOSE 3000
ENTRYPOINT ["sh", "./docker-entrypoint.sh"]
CMD ["node", "dist/server.js"]
