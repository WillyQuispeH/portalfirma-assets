# asset-channels (NestJS + Prisma) · producción en la Linode, junto a la API de Asset.
# Se construye en el servidor con docker compose (ver ../docker-compose.yml).

FROM node:22-alpine AS base
RUN apk add --no-cache openssl
WORKDIR /app

# --- builder: todas las dependencias, cliente de Prisma y compilación (también corre las migraciones) ---
FROM base AS builder
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile
COPY prisma ./prisma
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npx prisma generate && yarn build

# --- deps: solo lo de producción ---
FROM base AS deps
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production --ignore-scripts --prefer-offline

# --- runner ---
FROM base AS runner
ENV NODE_ENV=production TZ=UTC
USER node
COPY --chown=node:node package.json ./
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=node:node /app/dist ./dist
EXPOSE 4571
CMD ["node", "dist/main.js"]
