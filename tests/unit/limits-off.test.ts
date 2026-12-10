// The container (no Cloudflare daily quota) can turn the client message caps off: LOBBY_LIMITS=off.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActBudget, ACT_CAP, JOIN_LOOK_MAX } from '../../src/client/actBudget';
import { MoveThrottle } from '../../src/client/room/moveThrottle';
import { budgetLevel, budgetText } from '../../src/client/host/hostModel';
import { limitsOn } from '../../src/server/limits';
import { Net } from '../../src/client/net';
import { MESSAGE_BUDGET } from '@shared/constants';

describe('limitsOn (server setting)', () => {
  it('is on unless LOBBY_LIMITS says off', () => {
    expect(limitsOn({})).toBe(true);
    expect(limitsOn({ LOBBY_LIMITS: '' })).toBe(true);
    expect(limitsOn({ LOBBY_LIMITS: 'on' })).toBe(true);
    expect(limitsOn({ LOBBY_LIMITS: 'off' })).toBe(false);
    expect(limitsOn({ LOBBY_LIMITS: ' OFF ' })).toBe(false);
    expect(limitsOn({ LOBBY_LIMITS: 'nonsense' })).toBe(true); // anything unclear keeps the safe default
  });
});

describe('ActBudget with limits off', () => {
  it('lets every act through, far past the cap', () => {
    const b = new ActBudget();
    b.setUnlimited(true);
    for (let i = 0; i < ACT_CAP * 10; i++) expect(b.take('emote', 1000 + i)).toBe(true);
    expect(b.allowedAt('move', 5000)).toBe(5000);
    for (let i = 0; i < JOIN_LOOK_MAX * 5; i++) expect(b.takeJoinLook(1000 + i)).toBe(true);
  });
  it('still caps when limits are on (default)', () => {
    const b = new ActBudget();
    let sent = 0;
    for (let i = 0; i < ACT_CAP * 2; i++) if (b.take('emote', 1000 + i)) sent++;
    expect(sent).toBeLessThan(ACT_CAP * 2);
  });
});

describe('MoveThrottle with limits off', () => {
  it('sends every tap at once, with no 1 s gap and no per-minute cap', () => {
    const m = new MoveThrottle();
    m.unlimited = () => true;
    for (let i = 0; i < 50; i++) expect(m.request({ x: i, y: i }, 1000 + i * 10)).toEqual({ x: i, y: i });
  });
  it('keeps the 1 s gap when limits are on', () => {
    const m = new MoveThrottle();
    expect(m.request({ x: 1, y: 1 }, 1000)).not.toBeNull();
    expect(m.request({ x: 2, y: 2 }, 1100)).toBeNull();
  });
});

describe('host footer with limits off', () => {
  it('shows only the count, never red', () => {
    expect(budgetText(31_234, MESSAGE_BUDGET, false)).toBe('Messages today: 31,234');
    expect(budgetLevel(31_234, MESSAGE_BUDGET, false)).toBe('ok');
    expect(budgetText(1_234)).toBe('Messages today: 1,234 / 30,000 budget');
    expect(budgetLevel(29_000)).toBe('red');
  });
});

describe('Net learns the setting from welcome', () => {
  class FakeWS {
    static last: FakeWS | null = null;
    readyState = 0; sent: string[] = [];
    onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null;
    onclose: ((e: { code: number; reason: string }) => void) | null = null; onerror: (() => void) | null = null;
    constructor(public url: string) { FakeWS.last = this; }
    send(d: string) { this.sent.push(d); }
    close() { this.readyState = 3; }
  }
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const welcome = (extra: object) => ({ type: 'welcome', you: 'p01', token: 'tok-12345678', serverNow: 1, snapshot: { serverNow: 1 }, ...extra });
  const mk = () => new Net({ WebSocketCtor: FakeWS as unknown as typeof WebSocket, url: 'ws://x/ws', visibility: { state: 'visible', onVisible: () => {} } });

  it('limits:false turns the caps off; a later welcome without it turns them back on', () => {
    const net = mk();
    net.connect({ t: 'hello', playerId: 'p01', token: 'tok-12345678' });
    const ws = FakeWS.last!; ws.readyState = 1; ws.onopen?.();
    ws.onmessage?.({ data: JSON.stringify(welcome({ limits: false })) });
    expect(net.budget.unlimited).toBe(true);
    ws.onmessage?.({ data: JSON.stringify(welcome({})) });
    expect(net.budget.unlimited).toBe(false);
  });
});
