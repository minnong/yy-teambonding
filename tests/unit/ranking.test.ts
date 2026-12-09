import { describe, it, expect } from 'vitest';
import { createState, publicSnapshot, type Ctx } from '@shared/game/index';
import { nextLeader } from '@shared/game/calls';
import { compareTeams, rankPlayingTeams } from '@shared/ranking';
import { loadContent } from '@shared/content';
import { rankBoard } from '../../src/client/room/leaderboard';
import { leaderboardRows as phoneRows } from '../../src/client/ui/uiState';
import { leaderboardRows as hostRows, type HostState } from '../../src/client/host/hostModel';

const content = loadContent();
const ctx = (now: number): Ctx => ({ now, rng: () => 0.5, content });

/** Competition with pixel and comet tied on 60: comet got there first, pixel is earlier in teamOrder. */
function tied() {
  const s = createState(content, 1000);
  s.phase = 'competition';
  s.teams.otter!.status = 'departed';
  s.teams.otter!.departedOrder = 1;
  s.departures = ['otter'];
  s.teams.pixel!.score = 60; s.teams.pixel!.scoreChangedAt = 3000;
  s.teams.comet!.score = 60; s.teams.comet!.scoreChangedAt = 2000;
  return s;
}

describe('one ranking for every view (I2)', () => {
  it('ties go to the team that reached the score first, then teamOrder', () => {
    const s = tied();
    expect(s.teamOrder.indexOf('pixel')).toBeLessThan(s.teamOrder.indexOf('comet'));
    expect(rankPlayingTeams(s).map((t) => t.id).slice(0, 2)).toEqual(['comet', 'pixel']);
    // Equal score and time: teamOrder decides.
    s.teams.comet!.scoreChangedAt = 3000;
    expect(rankPlayingTeams(s).map((t) => t.id).slice(0, 2)).toEqual(['pixel', 'comet']);
    const order = new Map(s.teamOrder.map((id, i) => [id, i]));
    expect(compareTeams(order)(s.teams.pixel!, s.teams.comet!)).toBeLessThan(0);
  });

  it('CALL NEXT, the wall board, the phone overlay and the host board agree on a tie', () => {
    const s = tied();
    const snap = publicSnapshot(s, ctx(5000));
    expect(snap.teams.comet!.scoreChangedAt).toBe(2000); // the client can sort by it
    const leader = nextLeader(s);
    expect(leader).toBe('comet');
    const wall = rankBoard(snap, 20);
    expect(wall[0]!.kind).toBe('leader');
    expect(wall[0]!.text).toContain('COMET');
    expect(phoneRows(snap)[0]!.name).toBe('Comet');
    const hs: HostState = {
      type: 'hostState', snapshot: snap, msgCount: 0, lastCallAt: null, nextLeader: null,
      connectedPerTeam: Object.fromEntries(snap.teamOrder.map((id) => [id, { online: 0, total: 5 }])),
    };
    expect(hostRows(hs)[0]!.teamId).toBe(leader);
  });
});

describe('the goes-last team in every view', () => {
  const lastContent = structuredClone(content);
  lastContent.teams.find((t) => t.id === 'maple')!.goesLast = true;
  const lastCtx = (now: number): Ctx => ({ now, rng: () => 0.5, content: lastContent });
  const hostState = (snap: ReturnType<typeof publicSnapshot>): HostState => ({
    type: 'hostState', snapshot: snap, msgCount: 0, lastCallAt: null, nextLeader: null,
    connectedPerTeam: Object.fromEntries(snap.teamOrder.map((id) => [id, { online: 0, total: 5 }])),
  });

  /** Otter gone; maple top on 500 but goes last; comet 60, pixel 40; the rest on 0. */
  function withLast() {
    const s = createState(lastContent, 1000);
    s.phase = 'competition';
    s.teams.otter!.status = 'departed';
    s.teams.otter!.departedOrder = 1;
    s.departures = ['otter'];
    s.teams.maple!.score = 500; s.teams.maple!.scoreChangedAt = 1500;
    s.teams.comet!.score = 60; s.teams.comet!.scoreChangedAt = 2000;
    s.teams.pixel!.score = 40; s.teams.pixel!.scoreChangedAt = 2000;
    return s;
  }

  it('rankPlayingTeams is the one call order: the others ranked, then the goes-last team', () => {
    expect(rankPlayingTeams(withLast()).map((t) => t.id)).toEqual(['comet', 'pixel', 'mango', 'koala', 'nova', 'maple']);
  });

  it('CALL NEXT, the wall board, the phone overlay and the host board all put it after the others', () => {
    const s = withLast();
    const snap = publicSnapshot(s, lastCtx(5000));
    expect(snap.teams.maple!.goesLast).toBe(true); // the client can tell
    expect(nextLeader(s)).toBe('comet');

    const wall = rankBoard(snap, 22);
    expect(wall[0]!.kind).toBe('leader');
    expect(wall[0]!.text).toContain('COMET');
    expect(wall[5]!.kind).toBe('team');
    expect(wall[5]!.text).toMatch(/^🏁 MAPLE · LAST \.+500$/);
    expect(wall[6]!.kind).toBe('departed');

    const phone = phoneRows(snap);
    expect(phone[0]!.name).toBe('Comet');
    expect(phone[5]).toMatchObject({ kind: 'team', rank: null, name: 'Maple', score: 500, text: '🏁 Maple · goes last' });
    expect(phone[6]!.kind).toBe('departed');

    const host = hostRows(hostState(snap));
    expect(host[0]!.teamId).toBe('comet');
    expect(host[5]).toMatchObject({ kind: 'playing', teamId: 'maple', rank: null, text: '🏁 Maple · goes last', score: 500 });
    expect(host[6]!.kind).toBe('departed');
  });

  it('once it is the only team playing it leads everywhere, still marked as going last', () => {
    const s = withLast();
    for (const id of ['pixel', 'comet', 'mango', 'koala', 'nova']) {
      s.teams[id]!.status = 'departed';
      s.departures.push(id);
      s.teams[id]!.departedOrder = s.departures.length;
    }
    const snap = publicSnapshot(s, lastCtx(5000));
    expect(nextLeader(s)).toBe('maple');
    expect(rankBoard(snap, 22)[0]).toMatchObject({ kind: 'leader', text: expect.stringMatching(/^🏁 MAPLE/) });
    expect(phoneRows(snap)[0]).toMatchObject({ kind: 'leader', text: '🏁 Maple · goes last' });
    expect(hostRows(hostState(snap))[0]).toMatchObject({ teamId: 'maple', text: '🏁 Maple · goes last' });
  });
});
