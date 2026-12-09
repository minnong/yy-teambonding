#!/bin/sh
# Starts Team Lobby on the local Workers runtime. HOST_PIN must be set; it is written to the
# gitignored .dev.vars (where wrangler reads local secrets) rather than passed on the command line.
set -eu

if [ -z "${HOST_PIN:-}" ]; then
  echo "team-lobby: set the HOST_PIN environment variable (use 12+ random characters)" >&2
  exit 1
fi
umask 077
printf 'HOST_PIN=%s\n' "$HOST_PIN" > /app/.dev.vars
unset HOST_PIN

exec /app/node_modules/.bin/wrangler dev \
  --ip 0.0.0.0 \
  --port "${PORT:-8787}" \
  --persist-to /data \
  --local \
  --show-interactive-dev-session=false
