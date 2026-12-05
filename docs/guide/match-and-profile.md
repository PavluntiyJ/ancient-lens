# The match screen and your profile

What each part of the two windows shows: the match window (match table, analysis panels,
Notes and Settings) and the profile window. How they are shown over the game is in
[setup](setup.md#windows-hotkeys-and-tray). How the draft numbers are calculated is in
[the draft guide](draft.md); where the data comes from is in [setup and data](setup.md).
Screenshots use invented players and demonstration statistics; hero portraits are Valve
assets.

## Header and tools

The match window's header has five icons: **Match and draft**, **My profile**, **Item build**, **Notes** and
**Settings**. **My profile** brings up the profile window, which has no header of its own;
`Alt+Num 6` shows or hides it too.
The interface scale is in **Settings → Interface → Appearance**; the match screen also fits
itself to the window, so the scale rarely needs to change during a match.

The match window's title bar shows the phase, match ID, profile-loading progress, statistics
period and refresh control. The match clock is no longer shown above the table. If one
profile fails to load, its row says **Could not load**; hover the player for the reason.

Tools without a header icon open where they are needed:

- While no game data arrives, the match screen links **Manual draft** (compare heroes against
  picks you enter) and **Add players manually** (the manual roster: paste up to ten Dota IDs or
  profile links).
- When the game provides fewer than ten players, **Add players manually** appears beside that
  message.
- **GSI diagnostics** opens from **Settings → Connect Dota 2**.

The match icon stays lit while the manual draft or roster is open, and the Settings icon while
the diagnostics are.

## Match table

Two teams of five, one row per player:

- this match's role: the lane selected in the draft, or a team-wide guess marked as likely;
- rank, lifetime games and win rate;
- recent games over 7, 14, 30 and 90 days;
- main positions and their shares;
- frequent heroes with spam markers, and statistics for the current hero.

Your own row is marked. Each player has one role icon before the name: a lane selected in the
draft, or a dimmer guess. The player's hover card explains which. Avatars get the in-game slot
colour when the slot order is known, with the country flag in the corner.

**Professional players.** When STRATZ links an account to a professional player, the row
shows that name in light blue with a check, and the name used in Dota below it; the hover card
and the profile header show the same check. The name comes only from STRATZ's list of
professional accounts, matched by account ID, never guessed from a nickname, and it needs the
[statistics service](stats-service.md). No check means STRATZ links no professional name,
not that the player is not one.

**With me** counts earlier matches with or against that player in your loaded history, with
your win rate over matches whose result is known. Hover or focus the count for both heroes,
K/D/A and the result from your point of view; click a match to open it on Dotabuff. The current
match is excluded. An empty cell means no meeting was found in the loaded history, not proof
you have never met: older or OpenDota history may have no participant lists.

**Parties.** A coloured bracket left of the slot numbers joins players who queued together:
STRATZ recorded them in one party in their recent matches (solid), or they shared a team
in at least two recent matches without party data (dashed, likely). Hover the bracket for the
count. It appears after hero selection, with the profiles, and needs the
[statistics service](stats-service.md); a player with a private profile can still be found
through a public teammate. No bracket means no evidence, not a solo player.

Missing IDs, private profiles, loading and stale data are shown separately. The match screen
fits the window down to 90% scale, then scrolls. On taller windows the analysis panels grow
more slowly, leaving more room for the ten player rows.

## Analysis panels

Hero matchups, lane summary, picks for either side, meta picks, and counter picks. There are
two independent panels, three on a wide window, and they keep their size when switching
views. Switching panels does not fetch again.

| Shortcut    | Action                          |
| ----------- | ------------------------------- |
| `Alt+←/→`   | Switch the left panel           |
| `Shift+←/→` | Switch the right panel          |
| `Alt+↑/↓`   | Change the left panel's lane    |
| `Shift+↑/↓` | Change the right panel's lane   |
| `Alt+Num 5` | Bring the window over the game  |

In your own match the assigned position sets the initial lane. On Windows the panel keys work
over the game without clicking the window first. When they reach the game instead, and the
window shortcut, tray and fullscreen notes are in [setup](setup.md#windows-hotkeys-and-tray).

![Draft panels: lane summary, Radiant recommendations and counters to Dire](../images/draft-panels.png)

## Profile identity and accounts

My profile loads the name and avatar from the public Steam Community profile, separately
from OpenDota/STRATZ match history. Steam identity is cached for 15 minutes; **Refresh**
bypasses that identity cache. If Steam is unavailable, a saved identity is labelled as
saved, or the statistics provider's identity remains with an unavailable notice. A fresh
history timestamp does not claim that Steam identity refreshed. The Steam XML endpoint is
unversioned and may be unavailable or change.

Click your name to choose another saved account or **Add account** with a Dota ID or
SteamID64. This changes the viewed profile; it does not switch Steam or replace the account
automatically detected from the game. Ratings, saved readings and recorded matches remain
scoped to the selected account. The menu marks the app's current account. The cross beside a
saved account removes it from the menu; its saved readings and notes stay in the data file,
and adding the same ID again restores it. The game's current account always stays.

Without a live Dota reading, the medal can be derived from the same saved calibrated MMR
shown beside it. Its tooltip identifies the saved source and time. It is an MMR-based medal,
not a new game observation, and it never invents leaderboard placement. Calibration hides
this derived medal. The MMR value is white; the GPM heading has a gold coin symbol while match
values retain their comparison colours.

## Item build

The **Item build** button between **My profile** and **Notes** opens a separate page. It
follows your confirmed hero (**YOU**), with two independent sections:

- **Standard build:** up to three distinct observed five/six-item equipment sets,
  ranked by how often the same set appeared in final inventories. Additional sets require
  at least two sampled matches each. If no set repeats, show one observed set selected by
  the final-inventory popularity of its items. Purchase order comes from a representative
  match, not a timing model. Counts and win rates describe the observed set; they do not
  establish that buying it caused the wins. Sets do not change with the draft.
- **Good items this game:** situational additions ranked against the whole known enemy
  team. Each card names all positively measured enemies, so an item useful against several
  opponents benefits from each. Expand it for purchase comparisons and sample sizes.
  Allies have weight 0.5 and their total contribution is capped at half the enemy signal.

Sparse matchup data is a neutral status, not an error: the standard build remains visible.
A genuine fetch failure has a Retry button; an older saved sample is labelled separately.
The demo's thin Ember Spirit sample intentionally illustrates the standard-build fallback.

Data is from **OpenDota Explorer**, without STRATZ: at most 2,000 league matches per hero
from the last 365 days with a purchase log and ten player rows. Standard equipment sets
come from actual final inventories, excluding raw components; the purchase log establishes
order. The 24 most purchased eligible completed items are considered for matchup additions.
The sample combines roles, ranks and potentially patches. Its dates, fetch time and source
are displayed; new Dota items require updating the ID filter.

Situational ranking compares purchase win rates with/without an item inside and outside
each matchup, then shrinks small samples. Each group needs ten games. This is an association,
not a causal win-rate improvement. Current inventory, economy and allies' planned purchases
are unknown. Hovered or hidden picks never enter the calculation.

Changing picks reranks locally. Samples are cached for six hours; failed updates may use a
validated cache up to seven days old, labelled as saved. Only the item page requests item
statistics, using the same OpenDota budget as profiles. It runs on both desktop platforms.

## Draft tracking

Bans drop out of suggestions and counters. Hovered heroes remain tentative. The current match
survives a disconnect, and the last match stays on screen until another one starts.

## Hover cards

Every number has a card that says what it is and where it comes from; column headers with ⓘ
explain formulas and colour bands. Hovering a statistic of a match ranks all ten players of
that match (STRATZ history):

![Ten-player card for GPM with the own row highlighted](../images/match-card.png)

## Player notes and cards

Hover anywhere in the player cell (avatar, role or name) to open a card beside the row. It
shows the player's rank and all-time matches, country and Steam name, the selected period,
streak and main role, your notes, and links to Dotabuff, OpenDota, STRATZ and Steam. The card
lists the newest eight matches in the loaded period and up to ten earlier matches with or
against you, with both heroes, K/D/A and your result. Earlier meetings come from your own
history, so they can appear even for a private profile. Missing values stay unknown.

Move the pointer onto the card to use it. Click a match there to open it on STRATZ, or the
card outside the notes and links to open the full player card with history, teammates and
opponents. The SMURF label is a public-statistics heuristic, not proof.

![Player hover card with a note, site links, recent matches and earlier meetings](../images/player-card.png)

Notes are saved locally by Dota ID, and a player can have many. In a match card, **Add note
for this match** puts a new note on top of the earlier ones and keeps that match, the player's
hero and side; the card lists every note newest first, with the hero and the result of its
match once that match is in your saved history. **Open in Notes** shows the player on the
Notes page. The row marker's tooltip shows the newest note and how many there are.

**Notes** in the header lists the players with notes, with a search over names, Dota IDs,
note text, match IDs and heroes, and filters for players met as an ally, met as an enemy, or
with notes not tied to a match. The player's page shows how often they were in your saved
matches, with you and against you, and every note with its match. **Add another note** can
attach the note to your last saved match together or to no match; each note can be edited
or deleted on its own. To start notes about a player who is not listed, type their Dota ID or
SteamID64 in the search. Notes saved by an earlier version became the first note of their player,
linked to the recorded match they were written during or up to 15 minutes after. Your own
account takes no note; an older one about yourself still shows and can be deleted under
**Notes**. The optional chime and its volume are in
[Settings → Interface → Sound](setup.md#note-sound).

## Personal profile

The profile shows a rank medal with confidence, an interactive MMR chart, position breakdown,
match averages, and history with KP/DP, IMP, building damage, healing, measured MMR changes
and site links. Statistics are coloured against OpenDota hero benchmarks.

The **Type** column, between **Hero** and **Time**, shows the game mode over the lobby type
(Ranked, Unranked, Battle Cup, Tournament, Lobby for a practice or custom lobby) and the party
size: one figure for a solo queue, a group with the number of players who queued together.
The party comes from the party data STRATZ or OpenDota keep for the match; when neither
recorded a party, it is left out rather than shown as solo. Click the header to sort by lobby,
mode and party.

Filters cover period, hero, result, modes, position, duration, local start time and weekday,
and patch; active filters show as chips with a Reset. Incomplete history is labelled and can
be extended with **Load more history**. The match journal records your own matches from GSI,
so they stay visible when the account's match data is private. How history is cached and
when it is fetched again: [storage and privacy](setup.md#storage-and-privacy) and
[statistics service limits](stats-service.md#limits-and-failure-handling).

![Personal profile with rating, position breakdown, and match history](../images/profile.png)
