import { beforeEach, describe, expect, it } from 'vitest';
import { ClientMsgSchema } from '@shared/protocol';
import { clearMe, helloFor, loadMe, newToken, saveMe } from '../../src/client/identity';

beforeEach(() => clearMe());

describe('identity: lobby.me carries the room epoch', () => {
  it('saveMe/loadMe round-trips {playerId, token, epoch}', () => {
    saveMe({ playerId: 'p01', token: 'tok-12345678', epoch: 'e-abc-12' });
    expect(loadMe()).toEqual({ playerId: 'p01', token: 'tok-12345678', epoch: 'e-abc-12' });
  });

  it('an identity stored before epochs existed loads without one', () => {
    saveMe({ playerId: 'p01', token: 'tok-12345678' });
    expect(loadMe()).toEqual({ playerId: 'p01', token: 'tok-12345678' });
  });

  it('helloFor puts the stored epoch on the hello (and on a takeover), and it passes the wire schema', () => {
    const me = { playerId: 'p01', token: 'tok-12345678', epoch: 'e-abc-12' };
    const h = helloFor(me);
    expect(h).toEqual({ t: 'hello', playerId: 'p01', token: 'tok-12345678', epoch: 'e-abc-12' });
    expect(helloFor(me, true)).toEqual({ ...h, takeover: true });
    expect(ClientMsgSchema.safeParse(h).success).toBe(true);
  });

  it('without a stored epoch the hello carries none (the Room then sends it to the picker)', () => {
    const h = helloFor({ playerId: 'p01', token: 'tok-12345678' });
    expect('epoch' in h).toBe(false);
    expect(ClientMsgSchema.safeParse(h).success).toBe(true);
  });
});

describe('newToken without crypto.randomUUID (plain-http pages)', () => {
  // Browsers only offer crypto.randomUUID on https:// or localhost; a mock env at http://<ip>/ has none,
  // and picking a name used to throw "crypto.randomUUID is not a function".
  it('falls back to getRandomValues: 32 hex chars, different every time', () => {
    const c = { getRandomValues: <T extends ArrayBufferView>(a: T) => globalThis.crypto.getRandomValues(a as unknown as Uint8Array<ArrayBuffer>) as unknown as T } as unknown as Crypto;
    const a = newToken(c), b = newToken(c);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(b).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });
  it('still returns a usable token with no crypto at all', () => {
    const t = newToken({} as Crypto);
    expect(t.length).toBeGreaterThanOrEqual(8);
    expect(t.length).toBeLessThanOrEqual(64);
  });
  it('uses randomUUID when it exists', () => {
    expect(newToken({ randomUUID: () => 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' } as unknown as Crypto)).toBe('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
  });
});
