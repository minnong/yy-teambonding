// The one team ranking used everywhere a "leader" is shown or called (I2): CALL NEXT TEAM, the wall
// board, the phone leaderboard and the host board. Score descending, then whichever team reached
// that score first (earliest scoreChangedAt), then teamOrder. The goes-last team is held back:
// it comes after every other playing team, so it is only the leader once it is alone.
import type { Team, TeamId } from './types';

/** Comparator for Array.sort; `order` maps a team id to its teamOrder index. */
export function compareTeams(order: ReadonlyMap<TeamId, number>): (a: Team, b: Team) => number {
  const idx = (t: Team) => order.get(t.id) ?? Number.MAX_SAFE_INTEGER;
  return (a, b) => b.score - a.score || a.scoreChangedAt - b.scoreChangedAt || idx(a) - idx(b);
}

/**
 * Playing teams in call order: every team that is not goes-last, best first (compareTeams), then
 * the goes-last team if it is still playing. [0] is who CALL NEXT TEAM sends out. Works on the
 * server state and on a PublicSnapshot alike.
 */
export function rankPlayingTeams(s: { teamOrder: TeamId[]; teams: Record<TeamId, Team> }): Team[] {
  const order = new Map(s.teamOrder.map((id, i) => [id, i]));
  const playing = s.teamOrder
    .filter((id) => Object.hasOwn(s.teams, id) && s.teams[id]!.status === 'playing')
    .map((id) => s.teams[id]!);
  return [
    ...playing.filter((t) => !t.goesLast).sort(compareTeams(order)),
    ...playing.filter((t) => t.goesLast),
  ];
}
