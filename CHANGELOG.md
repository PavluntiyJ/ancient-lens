# Changelog

User-visible changes. Dates are when the change landed; 0.5.0 is the first binary prerelease.

## Unreleased

## 0.11.0 — December 6, 2026

Captains Mode and Captains Draft in the draft assistant: the captains' bans and picks from the
first ban, the turn in the title bar, ban candidates, and captain picks in the hero matchups.

### Added

- **Captains Mode and Captains Draft** in the draft assistant, with the optional game reader on:
  the captains' bans and picks count from the first ban, before any player owns a hero. The
  title bar shows the turn (for example "Ban 3/14 · Your turn" or "Pick 4/10 · Dire"). Before
  the first pick the pick pages rank heroes by position win rate, and during a ban the other
  side's best picks are titled as ban candidates. Hero matchups show each side's captain picks
  as they are made.

## 0.10.0 — December 5, 2026

Hero bias and shrunk hero win rate for draft pick suggestions, per-panel recommendation lanes, a
Type column with party size in profile history, bug-report logging, Windows panel keys over the
game, and a visual polish pass across the header, Settings, analysis panels, and controls.

### Added

- **Settings → Match statistics → Hero bias**: a list of heroes you prefer or avoid, each with its
  own strength (Light, Medium or Strong), added from a searchable grid of portraits. They move up
  or down in the pick suggestions for your own team. Off by default; positions, bans and the win
  rate filter still apply, and counter and meta picks are unchanged.
- The profile history has a **Type** column between **Hero** and **Time**: the game mode, the
  lobby type (Ranked, Unranked, Battle Cup, Tournament or Lobby) and how many players queued
  together, from STRATZ or OpenDota party data. It replaces the Mode column, which showed only
  with all modes selected; matches without recorded party data show no party mark.
- A log file for bug reports, `logs/ancient-lens.log` in the data folder, limited to 2 MB with
  IDs, tokens and your home folder name removed. **Settings → Data → Open log folder** opens it.

### Changed

- Segmented controls, filter chips, and panel radii (`6px` for controls and `8px` for panels)
  now share one visual language across Settings, Profile, Item build, Meta picks, and Notes,
  and match table group headers use a calm neutral-slate and accent hierarchy instead of
  purple and yellow.
- The analysis panels under the match table now show short named view tabs (`Matchups`, `Lanes`,
  `Rad picks`, `Dire picks`, `Meta`, `vs Dire`, `vs Rad` / `Your picks`, `Counters`) instead of
  anonymous dots, keeping the full panel names for tooltips and screen readers.
- **Settings** now opens with a compact connection status strip that jumps to each section,
  uses one inline-icon heading style and consistent setting rows across panels, lays out
  **Appearance** and **Sound** options in rows, and shows the platform and version badge under
  **New versions**.
- The window header now separates the match status, in-window pages, **My profile** (with a
  separate-window marker), the keyboard toggle pill, and window buttons into distinct zones,
  and hides `Profiles · 0/0 loaded` and the statistics period selector while no match is active.
- Each analysis panel has its own recommendation lane, so the left and right panels can show
  different lanes. `Alt+↑/↓` changes the left panel's lane and the new `Shift+↑/↓` the right
  panel's, matching `Alt+←/→` and `Shift+←/→`; both are rebindable in Settings. The lane you
  had chosen carries over to every panel, and your assigned position still sets them all.
- **Pick suggestions** now count the hero's own win rate in the position: 0.2 × (its win rate,
  adjusted for sample size, − 50) is added to the score, and the hover card shows it as **Hero
  win rate**. An offline check on about 150,000 finished matches found it the one change that
  clearly improves how well the score tells winners apart. A hero still needs a known pair against
  the picks to be suggested, and the minimum win rate filter still reads the plain rate.
- The Python launchers (`launch-fedora.py`, `start-personal-stratz.py`) are gone: **Connect
  STRATZ** in Settings is the one way to connect, also in a source build. A token they saved
  is still found, and the `ancient-lens-stats` unit they installed is ignored once its script
  is missing; the [Fedora guide](docs/guide/fedora.md#from-the-python-launcher) shows how to
  remove it and point the menu entry at the app.

### Fixed

- Secondary text (`--faint`) now meets WCAG AA contrast, hover states stay in the cool slate-blue
  palette, destructive buttons visibly react on hover, and bold Cyrillic text uses the 700 weight
  of Fira Sans Condensed.
- **Manual draft**, **Manual roster**, and **GSI diagnostics** now show plain titles with a back
  link to their parent screen, and **GSI diagnostics** displays the active overlay shortcut
  instead of a fixed `Alt + Num 5`.
- On Windows the analysis panel keys (`Alt`/`Shift` with the arrows) work while the
  match window is up over the game. Before, they reached the game unless the window had been
  given the keyboard first. The game gets them back when the window is hidden or minimized.
  Over the desktop or another program, a click now activates the windows as usual, so the
  keys work there too.
- The local Dota 2 GSI receiver rejects packets with excessive JSON nesting or too many values.
- All Random and Captains Draft matches from STRATZ are named instead of shown without a mode.
- With memory reading on, the match screen no longer shows the enemy team's roles during
  hero selection. The game hides them until every hero is picked, and the app now does the
  same; your own team's roles still appear.

## 0.9.0 — November 6, 2026

Several notes per player, each tied to its match, and a new Notes page. Existing notes are
converted on the first start and keep their text; settings and rating history are kept.

### Changed

- A player can have several notes. **Add note** in a match card adds a new note on top of the
  earlier ones and saves it with the match, the player's hero and side; the card lists every
  note with its match. Existing notes become the first note of their player, linked to the
  recorded match they were written during or shortly after.
- The **Notes** page shows the players with notes beside the selected player's notes: how
  often you met them, with you and against you, each note with its match and result, and
  **Add another note**. Notes can be searched by name, ID, text, match ID or hero, filtered by
  side, and edited or deleted one by one.

### Fixed

- If Ancient Lens fails to start after it has started its own statistics service (for
  example because another program holds the GSI port), it now stops that service instead of
  leaving it running.
- On Linux, a stopped `ancient-lens-stats` user service that the app starts is now checked
  for an older version too, so an outdated unit is restarted or reported in Settings at
  once instead of on the next launch.
- The statistics service refuses requests from web pages (any request with a browser
  `Origin` header), so a site cannot reach it on loopback and use up its STRATZ budget.
- The profile's IMP tooltip and match details rank all ten players by IMP again. A match
  first fetched before STRATZ computed IMP kept the other players without it; such matches
  are fetched once more, and later fetches fill what the first one lacked.
- After a restart the profile shows hero names and portraits at once instead of "Hero #N"
  while the hero list loads: a saved hero list older than an hour is used right away and
  refreshed in the background.

## 0.8.1 — November 5, 2026

A patch release: after updating, Ancient Lens no longer keeps using a statistics service left
running from the previous version. Existing settings, notes and rating history are kept.

### Fixed

- After an update, a statistics service still running from the previous version no longer
  leaves new fields such as professional names empty. On Linux the app restarts the
  `ancient-lens-stats` user service with the new binary; a service it did not start is left
  running, and Settings shows **Restart service** with both versions.

## 0.8.0 — November 5, 2026

This release adds the **Item build** page and a saved-account menu in My profile, finds the
Linux account without memory reading, and fixes typing in the windows above the game. Existing
settings, notes and rating history are kept.

### Added

- Professional players show the name STRATZ links to their account, in light blue with a
  check, above their Dota name in the match table; the hover card and profile header show it
  too. Needs the statistics service.
- On Linux, **My profile** finds the account signed in to Steam without memory reading, as on
  Windows. Before, with reading off, the account appeared only once a match started.
- Profile names wrap above the update status and open a saved-account menu. Browsing an
  alternate profile leaves automatic account detection and each account's MMR separate.
- Saved accounts can be removed from the menu; their saved readings and notes stay in the
  data file, and adding the ID again restores them. The game's current account stays.
- A saved calibrated MMR keeps its derived medal visible after Dota closes. MMR is white;
  the GPM table heading is gold with a coin icon.
- My profile refreshes names and avatars directly from Steam Community, including its
  Fastly avatar host; Steam identity updates have their own timestamp and cache fallback.
- Item build options for the own hero: up to three standard equipment sets ranked by observed
  frequency, with sample counts; additional sets require repeated observations and are omitted
  when unavailable.
- A separate **Item build** page between My profile and Notes: a standard observed build
  for your hero plus situational additions against multiple enemies, with ally influence
  capped at 50%. Limited matchup evidence keeps the standard build visible.

### Fixed

- With memory reading off, **Connect Dota 2** on Linux no longer reads the running game's
  environment and command line. It finds the account in Steam's files, as My profile does.
- Clicking **Add note** or **Edit note** in a player card, or any text field, in a window above
  the game gives the window the keyboard. Before, the field showed a cursor while the keys
  still went to Dota.
- Unknown results stay unknown. A meeting without a known result no longer counts as a loss
  in the **With me** summary. A hero without a measured match shows **—** instead of **0**
  in the profile's MMR column. A player whose match history failed to load is no longer
  called a private profile in the hover card, and the recent-match count shows **—**.
- The match window's hotkey and the tray's **Match window** entry return to **Match and
  draft** instead of restoring the page that was open last (**Notes**, **Settings** or
  **Item build**).
- Opening the account menu with several saved accounts no longer leaves some names as
  "Account <id>" or makes a profile history load fail with "Wait for loading to finish":
  Steam names wait for their own slots, and saved Steam names and item statistics no longer
  need a loading slot at all.
- **Item build** draws on a year of league matches instead of six months. OpenDota Explorer
  holds far fewer parsed matches lately, so the half-year sample was often too thin: about
  ten times more enemy matchups now have enough games to suggest an item.
- A failed **Item build** query no longer pauses match and profile loading from OpenDota for
  a minute; only an OpenDota rate limit still does.
- When Steam limits profile requests or stays unavailable, profile names wait as long as
  Steam asks (or a minute) instead of asking again on every menu open.
- Removing saved accounts keeps the data file small: only accounts the menu would otherwise
  bring back from saved readings are remembered, up to 256.
- **More** and **Columns** in the profile open their menus again. They had been placed below
  the window, so a click only added a scrollbar and nudged the page.
- Window options this system cannot offer (on Wayland, **Minimize when you switch to another
  app** and **Window keys only while Dota is in front**) are readable again: only the checkbox
  looks disabled, and the reason under it is no longer faint grey.

## 0.7.3 — October 31, 2026

A patch release: the windows step aside for other applications, the window keys stay with the
game, and on Linux the match window opens in front again. Existing settings, notes and rating
history are kept.

### Added

- The match and profile windows minimize to the taskbar when you switch to another
  application (a browser, a folder, the desktop, the taskbar); clicking the game or the windows
  themselves keeps them up. A window brought up by its key over another application takes the
  keyboard, so clicking back into that application minimizes it too. Bring them back from the
  taskbar, with their keys or the tray. Turn it off with **Minimize when you switch to another
  app** in **Settings → Interface → Window**. Not available on Wayland.
- The match and profile keys work only over Dota and the Ancient Lens windows; over a browser,
  a chat, the desktop or any other app the key reaches that app, whether or not Dota is
  running. The taskbar and the tray still bring the windows up. Turn it off with **Window keys
  only while Dota is in front** in **Settings → Interface → Window**. On Linux this applies
  only without the desktop portal.

### Changed

- Windows native UI checks run before packaging and on pull requests, with
  downloadable failure diagnostics and retries that reuse the built application.

### Fixed

- On Linux the match window opens in front of the profile window again. On Wayland a busy
  profile window could end up on top; on X11 the match window lost its place above other
  windows each time it was shown again. On X11 both windows now open in the middle of the
  screen instead of below and to the right of it.

## 0.7.2 — October 30, 2026

A patch release: the match screen no longer jumps at some Windows window sizes, and the two
windows open in a steadier order. Existing settings, notes and rating history are kept.

### Changed

- At start the match window opens in front and the profile window behind it, both already in
  place instead of appearing one after the other and then moving.
- The profile window opens in the middle of the screen at every start; it keeps its size.
- No more notes about yourself: your own row's note block has something else to say when you
  point at it.

### Fixed

- At some window sizes on Windows the match screen no longer jumps between two sizes without
  end: the match table showed a horizontal scroll bar at one of them.

## 0.7.1 — October 30, 2026

A small release: the match table marks parties, and player cards and the table fit better.
Existing settings, notes and rating history are kept. Party marks need the statistics service
from this release; an older service shows none.

### Added

- The match table marks players who queued together with a bracket beside their rows, from
  their recent public STRATZ match history (needs the statistics service). Likely parties
  without STRATZ party data are dashed.

### Changed

- Hover cards of match players list all loaded matches of the period, scrolling, instead of
  the newest eight.
- Player names in the match table are smaller and lighter, so longer names fit.

### Fixed

- The player card no longer extends past the top of the window when the match view is
  zoomed, and an empty note takes one line.
- Frequent heroes stay inside their column in narrow windows.

## 0.7.0 — October 30, 2026

This release refreshes the match table and player hover cards, simplifies notes, and adds
release notifications. Existing settings, notes and rating history are kept.

### New versions

- A notice above the match screen says when a newer Ancient Lens release is out, with
  **What's new** (the release page), **Later** (until the next start) and **Skip this
  version**. The app asks GitHub for its release list shortly after start and every 12
  hours; the request contains no account, settings or app version, and nothing is
  downloaded. Turn it off in Settings → Data → Updates.

### Match table

- A **With me** column replaces the MET badge: the number of your earlier matches with the
  player and your win rate in them; hover it for the list.
- The country flag sits in the corner of the avatar, and the Dotabuff, OpenDota and STRATZ
  links moved from the row into the player's hover card.
- The player's hover card opens from anywhere in the player cell (avatar, role or name), next
  to the row, and is built of blocks: who (avatar, name, all-time matches, rank, this match's
  role), facts (country, Steam name, the period, streak, main role, With me), the note, which
  opens its editor from anywhere in its block, site tiles (Dotabuff, OpenDota, STRATZ and now
  Steam), the newest eight matches with their result and how long ago they were, and your
  earlier matches with or against the player (both heroes, K/D/A and the result for you),
  which show for private profiles too because they come from your own history.
- Notes have one kind: Observation, Good teammate and Watch out are gone from the note
  forms, and older notes of any type look the same. The note marker is larger and its title
  gives the note's date; the hover card shows the date under the note.
- One role icon per player, before the name: the lane selected in the draft, or a dimmer
  guess. Its card says which in one line; lanes picked in the draft no longer show as extra
  icons under the name.
- The analysis panels keep less height before the screen grows (up to 150%), so a tall
  window gives the ten player rows more room.
- The match status (phase, match ID, profiles, period, refresh) moved into the window's title
  bar, and the match clock is gone, so the table starts higher. A player whose profile did not
  load no longer pushes the table down with a banner: the row says so, with the reason on hover.

### Sound

- The chime for a player with a note is two soft notes at 30% of the chime volume, once per
  match look; the separate "Watch out" chime is gone. Settings → Sound has a **Chime volume**
  slider (80% by default).

## 0.6.1 — October 29, 2026

0.6.0 was not published as a release, so this is the first release after 0.5.0 and also
includes everything listed under [0.6.0](https://github.com/PavluntiyJ/ancient-lens/blob/main/CHANGELOG.md#060--october-29-2026): two windows over the game,
Connect STRATZ, and the new Settings.

### First start and STRATZ

- First launch offers optional STRATZ setup after either memory-reader choice,
  explains faster player loading and extra match statistics, and remembers **Not
  now**. Provider settings are clearly titled **Connect STRATZ**.
- Website links use system libraries outside a Linux AppImage and check the
  browser launch result. STRATZ setup shows failures and an address to copy manually.

### Linux packages

- Releases include a Fedora package (`.rpm`), installed with `sudo dnf install`.
- Linux windows show the Ancient Lens icon in the task switcher and taskbar instead of
  a generic one: the desktop entry is now `ancient-lens.desktop`, matching the window.
  Linux release files are named `ancient-lens-<version>-…` accordingly.

## 0.6.0 — October 29, 2026

### Windows over the game

- **Two windows:** the match window (match table and draft panels) and the profile window
  open at start. Each is shown or hidden on its own, with its own global key (`Alt+Num 5` for
  the match, `Alt+Num 6` for the profile, both changeable in Settings → Interface → Shortcuts)
  or its close button; the app keeps running in the tray. The header's profile icon brings up
  the profile window, which opens at 1600×1000 and uses its full width.
- **The game keeps its sound:** both windows stay on top and, on Windows and on Linux with X11,
  appear without taking the keyboard from the game, so a game that mutes in the background
  keeps playing sound. Clicks work as usual; clicking a text field or the keyboard button in
  the title bar lets you type, and the game goes to the background until you click it again.
  Needs borderless or windowed mode. On Wayland the desktop decides, as before.
- Each window remembers its size and position.

### STRATZ

- **Connect STRATZ** in Settings and in the empty draft panels: open stratz.com/api, paste
  your token, and the app checks it, saves it in Windows Credential Manager or the Linux
  keyring and starts the statistics service that ships with the app. **Disconnect STRATZ**
  removes the token. On Linux the flow has not been tried on a desktop yet.

### Settings and navigation

- **Settings** opens with a Connections overview (Dota 2, STRATZ, memory reading: connected,
  needs setup or off, each with a button to its section) and groups the sections into
  Connections, Match & statistics, Interface and Data, with a side list on wide windows.
- The Tools (wrench) menu is gone. **Manual draft** and **Add players manually** open from the
  match screen while game data is missing or the roster is incomplete, **GSI diagnostics** from
  Settings → Connect Dota 2, and **Notes** has its own header icon. The interface scale is set
  in Settings → Appearance only.

### Memory readers

- **First start:** the app asks once whether to enable the reader that fills the roster,
  picks and bans of your own match, with its risk and the way back in Settings. **Not now**
  keeps it off, as before.
- **Windows:** reading the draft of your own match (picks, hovers, bans, lanes) and the
  ten-player roster after it are confirmed in a live ranked game on build 6969.

### Profile

- Removed the Bracket column from match history. A current MMR reading no longer shows a
  leaderboard position from cached public profile data.

## 0.5.0 — October 28, 2026

### Downloads

- A Windows installer, a portable Windows ZIP, an AppImage and a Debian package, with SHA-256
  checksums, on the Releases page. The [installation guide](docs/guide/install.md#download)
  explains installing, verifying and updating.

### Match screen

- Ten-player table with this match's role (picked lane, or a likely role for the team), your
  own row marked, ranks, lifetime and recent games, main positions, frequent heroes with spam
  markers, a MET badge for players from your earlier matches and Steam country flags.
- Analysis carousels: hero matchups, lane summary, picks for either side, meta picks and
  counter picks; two panels, three on wide windows, with keyboard switching.
- Hover cards on every number, with what it is and where it comes from; column headers
  explain formulas and colour bands.
- The screen fits the window down to 90% scale, keeps panel sizes stable and survives
  reconnects; the last match stays until another starts.

### Draft

- Hero statistics per rank bracket, chosen automatically for each match.
- Suggestions keep a hero's main positions only (at least 20% of its games), with an optional
  minimum win rate.
- Pair advantages are shrunk by sample size; bans drop out of suggestions and counters.

### Profile

- Redesigned page: header with rating and compact MMR chart, position cards, one filter bar
  (period, result, modes, duration, start time, weekday, patch) and a saved view.
- History coloured against the average of the hero on its position and match bracket; IMP in
  seven tones; KP, DP, building damage, healing and site links per match.
- Every match opens a ten-player card; a local match journal keeps your matches even when
  your provider history is private.
- A match you just played is coloured right away from the roles and medals of the live match
  (Linux), before providers have it.

### Players

- Notes from the player card or its hover card; an optional chime for noted players.

### Memory readers and setup

- Optional, read-only readers for your MMR, rank confidence, behaviour and communication
  scores and for the roster, picks, hovers, lanes and bans of your own match (Windows and
  Linux). Watching a friend's match live in the client shows all ten players too.
- Settings checks and repairs the Steam side of the game connection: the GSI file and the
  launch option.
- On Windows the statistics service needs no console after the first setup: the STRATZ token
  is kept in Windows Credential Manager, and Ancient Lens starts and stops the service. A
  service already running at `127.0.0.1:8787` is found automatically.
- One window with a tray icon; `Alt+Numpad 5` shows or hides it (a desktop portal shortcut on
  Linux). Every in-app key and the Windows show/hide key can be changed in Settings; a
  combination another program owns is reported and the previous one stays active.

### Fixes

- Caches are bounded and validated; long histories are kept; a recent history is reused for
  ten minutes and hero averages for a week.
- TLS certificate verification and other dependency security updates.

## 0.4.1 — October 12, 2026

Fedora support with batched statistics and native roster discovery; English interface and
documentation; installation, contribution and security guides.
