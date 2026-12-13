# One image for the TypeScript services: connectors, indexer, search (entry point chosen per container).
FROM node:20-bookworm-slim AS build
WORKDIR /app
RUN npm i -g pnpm@9.15.9 >/dev/null 2>&1
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY common ./common
COPY connectors ./connectors
COPY indexer ./indexer
COPY search ./search
RUN pnpm run build && pnpm prune --prod

FROM node:20-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
# Patched Debian packages; npm, npx and corepack are not needed at runtime (and carry their own CVEs).
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
# Amazon DocumentDB requires TLS with the RDS CA bundle.
ADD https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /app/certs/global-bundle.pem
RUN chmod 755 /app/certs && chmod 644 /app/certs/global-bundle.pem
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY proto ./proto
COPY indexer/synonyms.txt ./indexer/synonyms.txt
USER node
CMD ["node", "--import", "./dist/common/src/otel.js", "dist/search/src/main.js"]
