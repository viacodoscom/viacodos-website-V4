# Multi-stage hardened production Dockerfile for Via Codos Express + Azure SQL Backend
FROM node:22-alpine AS base
RUN apk add --no-cache openssl libc6-compat

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma/
RUN npm ci

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG DATABASE_URL="sqlserver://localhost:1433;database=viacodos_db;user=placeholder;password=placeholder;encrypt=true"
ENV DATABASE_URL=${DATABASE_URL}
RUN npx prisma generate && npm run build && npm prune --omit=dev

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 backend && \
    mkdir -p /app/storage/uploads /app/storage/cvs /app/storage/interviews /app/storage/signed-pdfs && \
    chown -R backend:nodejs /app/storage

COPY --from=builder --chown=backend:nodejs /app/package.json /app/package-lock.json ./
COPY --from=builder --chown=backend:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=backend:nodejs /app/dist ./dist
COPY --from=builder --chown=backend:nodejs /app/prisma ./prisma
COPY --from=builder --chown=backend:nodejs /app/assets ./assets

USER backend
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server.js"]

