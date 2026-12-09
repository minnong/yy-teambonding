# Team Lobby in a container, for environments other than Cloudflare (e.g. a team mock environment).
#
# It runs the same Worker and Durable Object code on Cloudflare's open-source runtime (workerd, via
# `wrangler dev`), so the game server, saved scores and WebSockets behave the same as the
# Cloudflare deploy. One container = one room; run a single replica.
#
#   docker build -t team-lobby .
#   docker run -p 8787:8787 -e HOST_PIN='a-long-pin' -v team-lobby-data:/data team-lobby
#
# Building on an Apple-silicon Mac for an x86 cluster: add `--platform linux/amd64` to the build.

# 1. Build the site (needs all dev tools), with the same roster check as `npm run deploy`.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run check-content && npx vite build --logLevel warn \
  && chmod -R g=u dist/client src content

# 2. Only what the server needs at runtime: wrangler (the local Workers runtime) and zod,
#    pinned to the versions in package-lock.json.
FROM node:24-bookworm-slim AS runtime-deps
WORKDIR /deps
COPY package-lock.json ./
RUN node -e "const l=require('./package-lock.json').packages; const v=(n)=>l['node_modules/'+n].version; \
      require('fs').writeFileSync('package.json', JSON.stringify({ private: true, type: 'module', \
        dependencies: { wrangler: v('wrangler'), zod: v('zod') } }))" \
  && rm package-lock.json \
  && npm install --no-audit --no-fund --omit=dev \
  && chmod -R g=u node_modules

# 3. Runtime image.
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    WRANGLER_SEND_METRICS=false \
    CLOUDFLARE_CF_FETCH_ENABLED=false \
    HOME=/home/node \
    PORT=8787
COPY --from=runtime-deps --chown=node:0 /deps/node_modules ./node_modules
COPY --from=build --chown=node:0 /app/package.json /app/wrangler.jsonc ./
COPY --from=build --chown=node:0 /app/src ./src
COPY --from=build --chown=node:0 /app/content ./content
COPY --from=build --chown=node:0 /app/dist/client ./dist/client
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/team-lobby
# Writable by the root group too, so platforms that run containers as a random user ID
# (e.g. OpenShift) work without changes.
RUN mkdir -p /data /home/node \
  && chown node:0 /app /data /home/node \
  && chmod 775 /app /data /home/node
USER node
EXPOSE 8787
# The room's saved state (roster, scores, calls). Mount a volume here so it survives restarts.
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["team-lobby"]
