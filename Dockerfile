# Multi-stage production build for MYFIN (Backend API + Frontend PWA)
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Copy workspace manifests
COPY package.json package-lock.json ./
COPY shared/package.json shared/package.json
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json

RUN npm ci

# Copy source code
COPY shared ./shared
COPY backend ./backend
COPY frontend ./frontend

# Build shared -> backend -> frontend PWA
RUN npm run build

# Prune devDependencies for leaner runtime image
RUN npm prune --omit=dev

FROM node:22-bookworm-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0
ENV DATABASE_PATH=/app/data/myfin.db
ENV BACKUP_DIR=/app/data/backups
ENV RECEIPT_DIR=/app/data/receipts

# Non-root user for security
RUN groupadd -r myfin && useradd -r -g myfin myfin \
  && mkdir -p /app/data/backups /app/data/receipts \
  && chown -R myfin:myfin /app

COPY --from=builder --chown=myfin:myfin /app/package.json ./
COPY --from=builder --chown=myfin:myfin /app/node_modules ./node_modules
COPY --from=builder --chown=myfin:myfin /app/shared/package.json ./shared/package.json
COPY --from=builder --chown=myfin:myfin /app/shared/dist ./shared/dist
COPY --from=builder --chown=myfin:myfin /app/backend/package.json ./backend/package.json
COPY --from=builder --chown=myfin:myfin /app/backend/dist ./backend/dist
COPY --from=builder --chown=myfin:myfin /app/frontend/dist ./frontend/dist

USER myfin

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "backend/dist/index.js"]
