# Digest pinned so builds are reproducible; Dependabot (docker ecosystem) bumps it.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS deps
WORKDIR /app
# The local hooks in .husky never run in a build.
ENV HUSKY=0
# .npmrc must be present before install so min-release-age/ignore-scripts/engine-strict apply to the build too.
COPY package*.json .npmrc ./
RUN npm ci --omit=dev
# sharp/msgpackr-extract need their install scripts; the allowlist skips the devDeps that aren't installed.
RUN npm rebuild sharp msgpackr-extract --foreground-scripts --ignore-scripts=false

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
WORKDIR /app
ENV NODE_ENV=production
ENV TZ="America/Sao_Paulo"
# pg_dump (backup before migrations) refuses a server newer than itself; production runs Postgres 16.
RUN apk add --no-cache tzdata postgresql18-client
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package*.json ./
COPY --chown=node:node src ./src
# Bind mounts land here; uid 1000 (node) must own the host dirs — see PR notes for the one-time chown.
RUN mkdir -p downloads appdata && chown node:node downloads appdata
EXPOSE 3001
USER node
# node fetch instead of curl/wget: no extra binary in the image. Coolify gates deploys on this.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# exec makes the app PID 1, so it gets SIGTERM straight from Docker.
CMD ["sh", "-c", "node src/scripts/migrateOnStart.js && exec node --import ./src/telemetry.js src/server.js"]
