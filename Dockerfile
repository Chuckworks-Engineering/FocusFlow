# FocusFlow web app: the static web build served by nginx (unprivileged, port 8080).
# The same nginx forwards /v1/ to the FocusFlow sync server, so the app and sync
# share one address (see compose.yaml and docs/DOCKER.md).
#
#   docker build -t focusflow-web .
#   docker run -p 8080:8080 focusflow-web

# The build output is plain HTML/JS, the same for every CPU: build once on the builder's platform.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
ENV EXPO_NO_TELEMETRY=1 CI=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npx expo export --platform web --output-dir dist

FROM nginxinc/nginx-unprivileged:stable-alpine
# Where /v1/ goes, and the DNS server used to find it (Docker's built-in one).
ENV FOCUSFLOW_SYNC_UPSTREAM=http://sync:8787 \
    FOCUSFLOW_RESOLVER=127.0.0.11
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
