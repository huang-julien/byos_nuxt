FROM node:26-slim AS build
WORKDIR /app
RUN npm install --global pnpm@10
COPY package.json pnpm-lock.yaml ./
# the `postinstall` script needs the sources: `nuxt build` prepares the project itself
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm build

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production NUXT_DATA_DIR=/data
RUN mkdir /data && chown node:node /data
COPY --from=build /app/.output ./.output
USER node
VOLUME /data
EXPOSE 3000
CMD umask 077; \
  [ -s "$NUXT_DATA_DIR/.env" ] || echo "NUXT_APP_SECRET=$(cat "$NUXT_DATA_DIR/app-secret" 2>/dev/null || head -c 32 /dev/urandom | base64)" > "$NUXT_DATA_DIR/.env"; \
  exec node --env-file="$NUXT_DATA_DIR/.env" .output/server/index.mjs
