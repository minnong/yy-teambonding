# Team Lobby: a "goes last" team

*Date: 2026-12-09. Status: approved by the organiser.*

## Why
The organiser is in Team 7 and must leave last. Team 1 already has a fixed slot (goes first at 2:00);
Team 7 now gets the opposite: a fixed last slot (2:30). Teams 2–6 still leave in score order.

## Approaches considered
- **A. Team 7 plays normally but is never called early.** Chosen: the team still has fun, the
  final boss naturally lands on it, and the organiser can run the host page the whole time.
- B. Team 7 sits out of scoring as "hosts". Rejected: the team would have nothing to play for.
- C. Facilitator skips Team 7 by hand (e.g. lowering its score). Rejected: error-prone and confusing.

## Behaviour
- **Content:** a team may have `"goesLast": true`. Validation: at most one team goes last, and it
  can't be the `goesFirst` team. Real roster: Team 7 (`maple`) goes last.
- **Scoring:** unchanged. The goes-last team earns points normally, and icebreakers with its
  players still give +10 to both teams.
- **Calling (`nextLeader`):** rank only the playing teams that are not goes-last (score, then earliest
  `scoreChangedAt`, then `teamOrder`, using the shared comparator). If no other team is playing,
  the goes-last team (if playing) is the leader. `host.callNext{expectedTeamId}` is otherwise
  unchanged, so it can never call the goes-last team while another team is still playing.
- **Final boss:** unchanged rule (sole playing team), which will be the goes-last team.
- **Leaderboards** (wall board, phone overlay, host page): rank the other playing teams. Then list
  the goes-last team as `🏁 {name} · {score} · goes last` while it is playing. It is never
  highlighted as the leader while another team is playing. Departed teams are listed as today.
  Host "Next up" follows `nextLeader`.
- **Undo / pause / reset / double-tap guards:** unchanged.
- **State:** `Team.goesLast` comes from content in `createState`, and again in `restore` for every
  team, so a save made before the flag existed (or with a forgotten Reset) still holds the right team
  back. `goesFirst` keeps its saved value (the host can change it). If the save has the content's
  goes-last team as `goesFirst`, that team keeps `goesFirst` and drops `goesLast`, so no team is both.
- **Host People panel:** no "goes last" control (content only, like the roster). The "Goes first"
  options leave out the goes-last team, and the server refuses it too.

## Slides
- Plan: 2:00 Team 1 · 2:05–2:25 Teams 2–6 in score order · 2:30 Team 7 goes last.
- Teams: 🏁 on Team 7, with a footnote.
- Who goes next: add "Team 7 goes last at 2:30".

## Not in scope
- Changing which team goes last from the host page.
- More than one fixed-last team.
