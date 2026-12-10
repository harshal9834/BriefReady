# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Install dependencies and build the production frontend bundle
# ==============================================================================
FROM node:22-slim AS builder

WORKDIR /app

# Copy lockfiles and manifest first for layer caching
COPY package.json package-lock.json* bun.lock* ./

# Install dependencies (legacy-peer-deps resolves Vite 8 optional esbuild peer range)
RUN if [ -f package-lock.json ]; then \
      npm ci --legacy-peer-deps; \
    else \
      npm install --legacy-peer-deps; \
    fi

# Optional public client-side build arg (never pass backend secrets as build args)
ARG VITE_GOOGLE_CLIENT_ID=""
ENV VITE_GOOGLE_CLIENT_ID=${VITE_GOOGLE_CLIENT_ID}

# Copy application source (secrets and .env files are excluded by .dockerignore)
COPY . .

# Build Vite production client assets into /app/dist
RUN npm run build

# ==============================================================================
# Stage 2: Minimal production runtime image
# ==============================================================================
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Copy runtime artifacts owned by non-root user "node"
COPY --from=builder --chown=node:node /app/package.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/server.ts ./
COPY --from=builder --chown=node:node /app/tsconfig.json ./
COPY --from=builder --chown=node:node /app/src ./src

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "run", "start"]

