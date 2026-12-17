# Builds the clinician web dashboard (dashboard.html) from app/ and serves it with Caddy, which also
# gets the HTTPS certificate and forwards /api/* to the Python API.
FROM node:24-alpine AS build
WORKDIR /app
COPY app/package.json app/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app/index.html app/dashboard.html app/vite.config.js ./
COPY app/src ./src
COPY app/public ./public
RUN npx vite build

FROM caddy:2-alpine
COPY --from=build /app/dist /srv/portal
COPY deploy/Caddyfile /etc/caddy/Caddyfile
