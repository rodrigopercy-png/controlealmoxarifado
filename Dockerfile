# ============================================================
# Stage 1: build - instala todas as deps (incl. dev) e compila TS -> JS
# ============================================================
FROM node:20-slim AS builder

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma

RUN npm ci

COPY . .

RUN npx prisma generate
RUN npm run build

# ============================================================
# Stage 2: runtime - imagem final enxuta, so com deps de producao
# ============================================================
FROM node:20-slim AS runtime

# dumb-init evita problemas de sinal/zumbi em containers (SIGTERM do Cloud Run)
RUN apt-get update -y && apt-get install -y --no-install-recommends dumb-init openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
COPY prisma ./prisma

RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

# Usuario nao-root (hardening basico de container)
RUN groupadd -r appgroup && useradd -r -g appgroup appuser
USER appuser

# Cloud Run injeta a variavel PORT automaticamente; main.ts ja le process.env.PORT
EXPOSE 8080

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/main.js"]
