# syntax=docker/dockerfile:1.7
# POORIA Hub — one image that serves the SPA, the REST API and the registry,
# with the real POORIA toolchain built from upstream sources.

ARG NODE_VERSION=22-bookworm

# ---------------------------------------------------------------- toolchain ---
# git + make + a C11 compiler + python3 build the `por` binary (see tooling/).
FROM node:${NODE_VERSION} AS toolchain
RUN apt-get update \
 && apt-get install -y --no-install-recommends git make gcc libc6-dev python3 ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY package.json ./
COPY tooling/fetch-pooria.mjs ./tooling/fetch-pooria.mjs
# Build the exact upstream revision the repository is pinned to, so the image's
# `por` matches vendor/pooria/SOURCE.json instead of floating with upstream main.
COPY vendor/pooria/SOURCE.json ./vendor/pooria/SOURCE.json
RUN POORIA_REF="$(node -p "require('./vendor/pooria/SOURCE.json').commit")" node tooling/fetch-pooria.mjs

# -------------------------------------------------------------------- build ---
FROM toolchain AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build -w @pooria-hub/api && npm run build -w @pooria-hub/web

# Only production dependencies survive into the runtime image.
FROM build AS production-deps
RUN npm prune --omit=dev --no-audit --no-fund

# ------------------------------------------------------------------ runtime ---
FROM node:${NODE_VERSION}-slim AS runtime
LABEL org.opencontainers.image.title="POORIA Hub" \
      org.opencontainers.image.description="Registry, playground, docs, community and learning platform for POORIA" \
      org.opencontainers.image.licenses="MIT"

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --system --gid 10001 hub \
 && useradd --system --uid 10001 --gid hub --home-dir /app --shell /usr/sbin/nologin hub

WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    DATA_DIR=/data \
    POR_BIN=/app/vendor/pooria/por \
    PLAYGROUND_ISOLATION=subprocess \
    NODE_OPTIONS=--no-warnings

COPY --from=production-deps /src/node_modules ./node_modules
COPY --from=production-deps /src/package.json ./package.json
COPY --from=build /src/apps/api/dist ./apps/api/dist
COPY --from=build /src/apps/api/package.json ./apps/api/package.json
COPY --from=build /src/apps/web/dist ./apps/web/dist
COPY --from=build /src/content ./content
COPY --from=build /src/vendor/pooria/por ./vendor/pooria/por
COPY --from=build /src/vendor/pooria/SOURCE.json ./vendor/pooria/SOURCE.json
COPY --from=build /src/data/.gitkeep ./data/.gitkeep

RUN mkdir -p /data && chown -R hub:hub /app /data
USER 10001:10001
VOLUME ["/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "apps/api/dist/server.js"]
