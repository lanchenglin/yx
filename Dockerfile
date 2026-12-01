FROM node:22.19.0-bookworm AS build
WORKDIR /opt/yx
RUN npm install --global bun@1.4.5 && test "$(bun --version)" = 1.4.5
COPY bun.lock bunfig.toml package.json ./
COPY packages ./packages
COPY patches ./patches
RUN ELECTRON_SKIP_BINARY_DOWNLOAD=1 bun install --frozen-lockfile
COPY src ./src
COPY scripts ./scripts
COPY config ./config
COPY resources ./resources
COPY schemas ./schemas
COPY integrations ./integrations
COPY CHANGELOG.md *.html vite.config.ts tsconfig*.json ./
COPY deploy/yx/build-proxy.mjs ./deploy/yx/build-proxy.mjs
RUN bun run build
RUN node --import ./deploy/yx/build-proxy.mjs --import tsx --conditions=ohmygame-source scripts/prepare-preinstalled-plugins.ts

FROM node:22.19.0-bookworm AS daemon
WORKDIR /opt/yx
COPY --from=build /usr/local/lib/node_modules/bun /usr/local/lib/node_modules/bun
RUN ln -s /usr/local/lib/node_modules/bun/bin/bun.exe /usr/local/bin/bun && install -d -m 0700 -o node -g node /var/lib/yx
COPY --from=build /opt/yx/node_modules ./node_modules
COPY --from=build /opt/yx/packages ./packages
COPY --from=build /opt/yx/dist ./dist
COPY --from=build /opt/yx/.runtime/preinstalled-plugins ./.runtime/preinstalled-plugins
COPY resources ./resources
COPY config ./config
COPY integrations ./integrations
COPY schemas ./schemas
COPY package.json LICENSE ./
USER node
CMD ["node", "dist/daemon/server.js"]

FROM node:22.19.0-bookworm-slim AS gateway
WORKDIR /opt/yx
COPY --from=build /opt/yx/dist/renderer ./renderer
COPY deploy/yx/gateway.mjs deploy/yx/credentials.mjs ./
RUN install -d -m 0750 -o 1001 -g 0 /run/yx-access
USER 1001:0
CMD ["node", "gateway.mjs"]
