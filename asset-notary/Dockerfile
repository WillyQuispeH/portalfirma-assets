# asset-notary (Next.js, salida standalone) · la página de la revisión notarial, en la Linode junto a la API de Asset.
# Se construye en el servidor con docker compose (ver ../docker-compose.yml). Escucha en 127.0.0.1:4573 y nginx
# (notary-asset.portalfirma.cl) lo publica. El navegador llama a /api-asset/notary y Next lo reenvía a la API local.

FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

FROM base AS builder
# los reenvíos de next.config.ts se fijan al construir: la API del mismo servidor
ARG ASSET_API_URL=http://127.0.0.1:4570/v1
ENV ASSET_API_URL=$ASSET_API_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN yarn build

FROM base AS runner
ENV NODE_ENV=production PORT=4573 HOSTNAME=127.0.0.1 TZ=UTC
USER node
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
EXPOSE 4573
CMD ["node", "server.js"]
