# Team Lobby: clearer team riddles, 15 s skip, warm-up hint

*Date: 2026-12-09. Status: approved by the organiser.*

## Why
Riddles are shared per team (one riddle, anyone answers, a skip moves the whole team on). Testers
found that a skip by a teammate looked like a bug, and the Riddle button being absent during
warm-up also looked like a bug.

## Approaches
- **Keep shared riddles and make sharing visible.** Chosen. It keeps teams talking at their table.
- Per-person riddles. Rejected: it removes the teamwork, bigger teams would get through riddles
  faster, the pool would run out, and it is too big a change the day before the event.

## Behaviour
1. **Skip lockout:** `RIDDLE_SKIP_LOCK_MS` = **15 000** (was 30 000). Copy that says "30 s" becomes
   "15 s" (README, slides builder).
2. **Riddle modal:** a line under the title reads "Your team's riddle — anyone on your team can
   answer". This applies to riddles only, not the final boss.
3. **Skip confirm:** tapping Skip asks, inside the modal, "Skip for your whole team? Everyone waits
   15 s." with **Skip for team** / **Cancel**. Only the confirm sends `riddleSkip`. The one-shot
   send guard still applies.
4. **Who did it:** the server's team `riddle` message gains optional `by` (player id) and `how`
   (`'solved' | 'skipped'`) when the riddle changed because of someone's answer or skip. Teammates
   other than `by` get a toast: "{name} solved the riddle! +30" or "{name} skipped the riddle — next
   one in 15 s". There is no toast for the player who did it, nor for the catch-up riddle sent after
   welcome / start / undo (those carry no `by`).
5. **Warm-up hint:** during warm-up, standing at your own table shows a non-clickable, greyed pill in
   the Riddle button's place: "🧩 Riddles unlock at {startsAt}". `startsAt` is an optional content
   field (real roster: `"2pm"`). Without it the pill reads "🧩 Riddles unlock when the game starts".
   It is hidden when paused, and never shown in competition, where the real button takes over.

## Not changed
Riddle scoring (+30), pool order, near-own-table rule, final boss, message budget (no new messages
from clients; one existing server message gains two optional fields).
