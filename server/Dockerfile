# peakHEALTH home server.
#
# Built from the repository root, because the compose file uses
# `context: ./app` and `dockerfile: server/Dockerfile`:
#
#   docker compose build api
#
# Two processes run from the same image: the REST API on 8080 and the coach MCP
# server on 8081 (both started by dist/server.js).

FROM node:24-alpine AS build
WORKDIR /app/server

# Dependencies first, so source edits do not reinstall them.
COPY server/package.json server/package-lock.json ./
RUN npm ci

COPY server/tsconfig.json server/tsconfig.build.json ./
COPY server/src ./src
RUN npm run build

FROM node:24-alpine AS runtime
WORKDIR /app/server
ENV NODE_ENV=production

COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/server/dist ./dist

# AVATAR_DIR defaults to /data/avatars (a named volume in compose). The image
# runs as root on purpose: a bind-mounted or named /data volume is then always
# writable, which matters more on a home server than rootless hardening here.
RUN mkdir -p /data/avatars

EXPOSE 8080 8081
CMD ["node", "dist/server.js"]
