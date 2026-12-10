// The goes-last team (docs/superpowers/specs/2026-12-09-goes-last-design.md): it plays and scores
// normally but is never called while another team is still playing. The fixture roster has no
// goes-last team, so these tests mark maple (the last slot, 6 players) as goes-last themselves.
import { describe, it, expect } from 'vitest';
import { apply, createState, persistable, restore, type Ctx, type Result } from '@shared/game/index';
import type { Persisted } from '@shared/game/state';
import { nextLeader } from '@shared/game/calls';
import type { Action } from '@shared/protocol';
import type { Content, GameState } from '@shared/types';
import { loadContent, validateContent } from '@shared/content';
import { spawnFor } from '@shared/layout';

const base = loadContent();
/** The fixture roster with maple (Team 7's slot) as the goes-last team. */
const content: Content = structuredClone(base);
content.teams.find((t) => t.id === 'maple')!.goesLast = true;

const ctx = (now: number): Ctx => ({ now, rng: () => 0.5, content });
const run = (s: GameState, a: Action, now: number): Result => apply(s, a, ctx(now));
const clone = (s: GameState) => structuredClone(s);
const LEADER_CHANGED = 'The leader changed, check again';
const STEPS = content.boss.steps;
const playing = (s: GameState) => s.teamOrder.filter((id) => s.teams[id]!.status === 'playing');
const bossMsgs = (r: Result) => r.out.filter((o) => o.msg.type === 'boss');
const banners = (r: Result) => r.out.filter((o) => o.msg.type === 'banner').map((o) => o.msg.type === 'banner' && o.msg.text);

/** Competition started at `now` with every player connected; otter (goesFirst) has departed. */
function competing(now = 1000): GameState {
  const s = createState(content, now);
  for (const p of content.players) run(s, { type: 'connect', playerId: p.id }, now);
  run(s, { type: 'host.startCompetition' }, now);
  s.nextCollectibleAt = 1e12;
  return s;
}
const callNext = (s: GameState, now: number) => run(s, { type: 'host.callNext', expectedTeamId: nextLeader(s)! }, now);

describe('goes last: content', () => {
  it('accepts one goes-last team that is not the goesFirst team', () => {
    expect(validateContent(content)).toEqual([]);
  });

  it('rejects two goes-last teams', () => {
    const c = structuredClone(content);
    c.teams.find((t) => t.id === 'nova')!.goesLast = true;
    expect(validateContent(c).join('\n')).toContain('at most one team can have goesLast (found 2)');
  });

  it('rejects a team that is both goesFirst and goesLast', () => {
    const c = structuredClone(base);
    c.teams.find((t) => t.id === 'otter')!.goesLast = true;
    expect(validateContent(c).join('\n')).toContain('team otter cannot have both goesFirst and goesLast');
  });
});

describe('goes last: state', () => {
  it('createState copies goesLast from content, false when absent', () => {
    const s = createState(content, 1000);
    expect(s.teams.maple!.goesLast).toBe(true);
    expect(Object.values(s.teams).filter((t) => t.goesLast).map((t) => t.id)).toEqual(['maple']);
    expect(Object.values(createState(base, 1000).teams).every((t) => t.goesLast === false)).toBe(true);
  });

  /** A save from before goesLast existed: the same state with the field stripped from every team. */
  const oldSave = (s: GameState): Persisted => {
    const saved = JSON.parse(JSON.stringify(persistable(s))) as Persisted;
    for (const t of Object.values(saved.teams)) delete (t as { goesLast?: boolean }).goesLast;
    return saved;
  };

  it('restore takes goesLast from content, so an old save (no Reset) still holds the team back', () => {
    const s = competing();
    s.teams.maple!.score = 500;
    const back = restore(oldSave(s), content, 9000);
    expect(back.teams.maple!.goesLast).toBe(true);
    expect(Object.values(back.teams).filter((t) => t.goesLast).map((t) => t.id)).toEqual(['maple']);
    expect(nextLeader(back)).toBe('pixel');
    // content wins over the save both ways
    const saved = JSON.parse(JSON.stringify(persistable(s))) as Persisted;
    expect(restore(saved, base, 9000).teams.maple!.goesLast).toBe(false);
  });

  it('restore keeps a saved goesFirst and drops goesLast when content marks that same team goes-last', () => {
    const s = createState(base, 1000);
    expect(run(s, { type: 'host.setGoesFirst', teamId: 'maple' }, 1000).error).toBeUndefined(); // before goes-last existed
    const back = restore(oldSave(s), content, 9000);
    expect(back.teams.maple!.goesFirst).toBe(true);
    expect(back.teams.maple!.goesLast).toBe(false);
    expect(Object.values(back.teams).some((t) => t.goesFirst && t.goesLast)).toBe(false);
    expect(back.teams.otter!.goesFirst).toBe(false);
  });

  it('the host cannot make the goes-last team go first', () => {
    const s = createState(content, 1000);
    const before = clone(s);
    const r = run(s, { type: 'host.setGoesFirst', teamId: 'maple' }, 1000);
    expect(r.error).toBe('That team goes last, so it cannot go first');
    expect(s).toEqual(before);
    expect(run(s, { type: 'host.setGoesFirst', teamId: 'nova' }, 1000).error).toBeUndefined();
    expect(s.teams.nova!.goesFirst).toBe(true);
  });
});

describe('goes last: nextLeader', () => {
  it('skips the goes-last team while any other team is playing, however high its score', () => {
    const s = competing();
    s.teams.maple!.score = 500;
    s.teams.pixel!.score = 30;
    s.teams.comet!.score = 40;
    expect(nextLeader(s)).toBe('comet');
    // all others on 0: teamOrder decides among them, never maple
    for (const id of ['pixel', 'comet']) s.teams[id]!.score = 0;
    expect(nextLeader(s)).toBe('pixel');
  });

  it('keeps the shared tie-breaks among the other teams', () => {
    const s = competing();
    s.teams.maple!.score = 30;
    s.teams.maple!.scoreChangedAt = 1000; // reached 30 first, but goes last
    for (const id of ['pixel', 'mango']) s.teams[id]!.score = 30;
    s.teams.pixel!.scoreChangedAt = 5000;
    s.teams.mango!.scoreChangedAt = 4000;
    expect(nextLeader(s)).toBe('mango');
    s.teams.mango!.scoreChangedAt = 5000;
    expect(nextLeader(s)).toBe('pixel');
  });

  it('is the goes-last team once nobody else plays, and null once it has gone too', () => {
    const s = competing();
    s.teams.maple!.score = 500;
    for (const id of ['pixel', 'comet', 'mango', 'koala']) s.teams[id]!.status = 'departed';
    expect(nextLeader(s)).toBe('nova'); // nova on 0 still goes before maple on 500
    s.teams.nova!.status = 'departed';
    expect(nextLeader(s)).toBe('maple');
    s.teams.maple!.status = 'departed';
    expect(nextLeader(s)).toBeNull();
  });
});

describe('goes last: host.callNext', () => {
  it('refuses to call the goes-last team while another team is playing, leaving state unchanged', () => {
    const s = competing();
    s.teams.maple!.score = 500;
    const before = clone(s);
    const r = run(s, { type: 'host.callNext', expectedTeamId: 'maple' }, 2000);
    expect(r.error).toBe(LEADER_CHANGED);
    expect(r.out).toEqual([]);
    expect(s).toEqual(before);
  });

  it('refuses a stale expectedTeamId for the goes-last team after an undo brings another team back', () => {
    const s = competing();
    s.teams.maple!.score = 500;
    for (let i = 0; i < 5; i++) expect(callNext(s, 2000 + i * 1000).error).toBeUndefined();
    expect(playing(s)).toEqual(['maple']);
    expect(nextLeader(s)).toBe('maple'); // the host opens the confirm for maple…
    expect(run(s, { type: 'host.undoCall' }, 8000).error).toBeUndefined(); // …someone undoes nova
    const before = clone(s);
    const r = run(s, { type: 'host.callNext', expectedTeamId: 'maple' }, 9000);
    expect(r.error).toBe(LEADER_CHANGED);
    expect(s).toEqual(before);
    expect(s.teams.maple!.status).toBe('playing');
  });

  it('calls the others in score order, then the goes-last team last', () => {
    const s = competing();
    s.teams.maple!.score = 500;
    s.teams.koala!.score = 50;
    s.teams.nova!.score = 40;
    const order: string[] = [];
    for (let i = 0; i < 6; i++) {
      order.push(nextLeader(s)!);
      expect(callNext(s, 2000 + i * 1000).error).toBeUndefined();
    }
    expect(order).toEqual(['koala', 'nova', 'pixel', 'comet', 'mango', 'maple']);
    expect(s.teams.maple!.departedOrder).toBe(7);
  });
});

describe('goes last: final boss and undo', () => {
  it('after every other team is called, the goes-last team is the sole team and gets the boss', () => {
    const s = competing();
    s.teams.maple!.score = 500;
    for (let i = 0; i < 4; i++) {
      const r = callNext(s, 2000 + i * 1000);
      expect(bossMsgs(r)).toEqual([]);
    }
    expect(nextLeader(s)).toBe('nova');
    const r = callNext(s, 9000);
    expect(r.error).toBeUndefined();
    expect(playing(s)).toEqual(['maple']);
    expect(banners(r)).toContain('FINAL BOSS: escape the lobby!');
    expect(bossMsgs(r)).toEqual([
      { to: { team: 'maple' }, msg: { type: 'boss', index: 0, q: STEPS[0]!.q, done: false, intro: content.boss.intro } },
    ]);
    // and its players can answer it
    s.motions.p31 = { path: [spawnFor(6, 0)], startedAt: 0 };
    expect(run(s, { type: 'bossAnswer', playerId: 'p31', text: STEPS[0]!.answers[0]! }, 10000).error).toBeUndefined();
    expect(s.teams.maple!.bossIndex).toBe(1);
  });

  it('undoing the last call while the goes-last team was alone brings back two teams, and nextLeader skips it again', () => {
    const s = competing();
    s.teams.maple!.score = 500;
    for (let i = 0; i < 5; i++) expect(callNext(s, 2000 + i * 1000).error).toBeUndefined();
    expect(playing(s)).toEqual(['maple']);
    const u = run(s, { type: 'host.undoCall', expectedTeamId: 'nova' }, 8000);
    expect(u.error).toBeUndefined();
    expect(playing(s)).toEqual(['nova', 'maple']);
    expect(nextLeader(s)).toBe('nova');
    // maple loses the boss for now
    expect(bossMsgs(u)).toEqual([{ to: { team: 'maple' }, msg: { type: 'boss', index: 0, q: null, done: false } }]);
  });
});
