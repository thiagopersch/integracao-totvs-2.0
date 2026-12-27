FROM node:24-alpine AS base
RUN corepack enable && corepack prepare npm@latest --activate
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Só o que o postinstall precisa (prisma generate + scripts/generate-relations.ts), para o cache do
# `npm ci` não ser invalidado a cada mudança no código.
FROM base AS deps
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
COPY scripts/generate-relations.ts ./scripts/
RUN npm ci

# Chromium do Alpine para o playwright-core (Teste de Ficha PS / automação de navegador) —
# playwright-core não baixa Chromium embutido, então aponta para o binário do sistema via
# PLAYWRIGHT_CHROMIUM_PATH. O Chromium do Alpine (musl) não é o binário oficial do Playwright,
# mas é o padrão conhecido de contorno em imagens Alpine (mesmo usado com Puppeteer).
FROM base AS chromium-base
RUN apk add --no-cache chromium nss freetype freetype-dev harfbuzz ca-certificates ttf-freefont
ENV PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium-browser

# Também é a imagem do serviço `migrate` do docker-compose.
FROM chromium-base AS development
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/generated ./generated
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

# Só o `next build`. Parte das páginas é pré-renderizada lendo o banco, então o build sobe um
# Postgres vazio e descartável aqui dentro (como o CI faz); nada dele vai para a imagem final.
# Migrations e permissões do banco de verdade rodam no serviço `migrate`.
FROM base AS builder
RUN apk add --no-cache postgresql17 postgresql17-contrib \
 && mkdir -p /run/postgresql && chown postgres:postgres /run/postgresql
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/generated ./generated
COPY . .
# Nenhum é segredo. Ficam fixos no build: os NEXT_PUBLIC_* vão para o bundle do navegador e o
# BLOB_STORE_ID entra na configuração do next/image.
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ARG NEXT_PUBLIC_SENTRY_DSN
ARG BLOB_STORE_ID
# AUTH_SECRET é falso, só para passar na validação de config/app.config.ts. O heap padrão do Node
# não basta para compilar o projeto.
RUN su postgres -c "initdb -D /tmp/pg -A trust && pg_ctl -D /tmp/pg -w -o '-c listen_addresses=127.0.0.1' start" \
 && export DATABASE_URL=postgresql://postgres@127.0.0.1:5432/postgres AUTH_SECRET=build-only-placeholder \
 && npx prisma migrate deploy --schema=prisma/schema.prisma \
 && NODE_OPTIONS=--max-old-space-size=6144 npx next build \
 && su postgres -c "pg_ctl -D /tmp/pg -w stop" \
 && rm -rf .next/cache \
 && npm prune --omit=dev --ignore-scripts

FROM chromium-base AS production
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/cache-handlers ./cache-handlers
COPY --from=builder /app/next.config.ts /app/package.json ./
RUN mkdir -p public/uploads && chown node:node public/uploads
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start"]
