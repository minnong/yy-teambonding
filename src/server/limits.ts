/**
 * Client message caps (the act cap and move throttle) protect Cloudflare's free daily request quota.
 * A self-hosted container has no such quota, so it can turn them off with LOBBY_LIMITS=off.
 * Anything else, including unset, keeps them on.
 */
export function limitsOn(env: { LOBBY_LIMITS?: string }): boolean {
  return (env.LOBBY_LIMITS ?? '').trim().toLowerCase() !== 'off';
}
