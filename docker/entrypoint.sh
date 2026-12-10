#!/bin/sh
# Starts Team Lobby on the local Workers runtime. HOST_PIN must be set; it is written to the
# gitignored .dev.vars (where wrangler reads local secrets) rather than passed on the command line.
set -eu

if [ -z "${HOST_PIN:-}" ]; then
  echo "team-lobby: set the HOST_PIN environment variable (use 12+ random characters)" >&2
  exit 1
fi
case "$HOST_PIN" in
  *"
"*) echo "team-lobby: HOST_PIN must be on one line" >&2; exit 1 ;;
esac
# .dev.vars is a dotenv file: unquoted, a `#` starts a comment and `$` expands, which silently
# changes the PIN. Quote it so every character is kept: single quotes unless the PIN has one,
# then backticks; a PIN containing both is refused.
case "$HOST_PIN" in
  *"'"*)
    case "$HOST_PIN" in
      *'`'*) echo "team-lobby: HOST_PIN can't contain both ' and \` — pick another PIN" >&2; exit 1 ;;
    esac
    Q='`' ;;
  *) Q="'" ;;
esac
umask 077
printf 'HOST_PIN=%s%s%s\n' "$Q" "$HOST_PIN" "$Q" > /app/.dev.vars
unset HOST_PIN Q

exec /app/node_modules/.bin/wrangler dev \
  --ip 0.0.0.0 \
  --port "${PORT:-8787}" \
  --persist-to /data \
  --local \
  --show-interactive-dev-session=false
