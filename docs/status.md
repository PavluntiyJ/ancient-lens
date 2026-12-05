# Status and roadmap

What works is listed per platform in the [README](../README.md#what-works-on-each-platform);
changes are in the [changelog](../CHANGELOG.md). This page lists what is known to be missing
or unverified, and what is planned.

## Not provided

- No installer signing or automatic updates. The app announces a new release and links to
  it; you install it yourself ([installation](guide/install.md#update)).
- No hosted statistics service. STRATZ features need your own token; **Connect STRATZ** in
  Settings saves it and starts the bundled [statistics service](guide/stats-service.md).
  OpenDota works without one, with fewer features and a rate limit.
- macOS is not supported.

## Known limitations

- **Local profile update:** Steam Community's unversioned public XML can fail or change, in
  which case the app keeps a labelled saved or provider identity. MMR-based medals are
  estimates, not freshly observed rank or leaderboard data; calibration hides the derived
  medal. Browsing an alternate account is read-only, so automatic account detection and the
  active Steam identity stay with the game.

- **Item recommendations:** the first version uses historical purchases in OpenDota's league
  sample, across roles/ranks and potentially patches. Sparse matchups retain the standard
  build without situational additions. Standard builds are observed five/six-item sets ranked
  by frequency, in an observed purchase order, across all roles. There is no live inventory or
  economic/timing model, and the completed-item ID filter needs maintenance for new items.
- **Native CI coverage:** Windows runs the native UI scenarios before packaging
  and preserves reusable executables and failure diagnostics. Linux runs the same
  scenarios on a virtual X11 screen in a Fedora container, not yet as a required
  check; the Wayland side of session-dependent checks still needs a local Wayland
  desktop run. See [verification](dev/verification.md#ci).
- **Own account on Linux:** Steam's files say which account Steam signs in to, not whether
  it is signed in now. While Steam runs at its login screen, Linux keeps naming the last
  automatic login; Windows reads the signed-in user and names none.
- **Restart notice after setup:** a Dota started before `-gamestateintegration` was added is
  noticed only on Linux with memory reading allowed, from the game's command line. Windows,
  and Linux with reading off, report the connection as ready; restart Dota by hand.
- **Memory readers** are validated on specific game builds (see the
  [maintenance guide](dev/native-reader.md#verified-builds)). A game update can make them
  report `unsupported` until discovery is checked again. The anti-cheat response to external
  reading is unknown; reading is off by default.
- **Connect STRATZ on Linux** saves the token with `secret-tool` and starts the
  `stats-service` shipped in the packages. Checked on a Fedora 44 KDE desktop; other
  desktops and keyrings are covered by the build and the unit tests only.
- **Windows over the game:** on Windows the match and profile windows are shown and clicked
  without taking the keyboard from the game; that Dota keeps its sound with a window shown has
  not yet been checked in a live match. Exclusive fullscreen covers the windows. On Linux the
  same works on X11 when the window manager honours the focus hint (checked with KWin through
  XWayland, `GDK_BACKEND=x11`, not in a full X11 session); on **Wayland** the compositor
  decides stacking, focus and placement, so the windows cannot be kept above the game or shown
  without activation by the app (KDE: **Keep Above Others** or a window rule), showing one puts
  the game in the background, and KWin moves a window off the centre when it would cover a
  smaller one completely, such as the profile window over a terminal.
- **Minimizing for other applications:** both windows minimize when another program is activated.
  Checked on Windows with isolated data; that clicking the game keeps them up is covered by
  unit tests only, never with the game running. On Linux X11 the active window's
  `_NET_WM_PID` names the program; this path was run with KWin through XWayland, not in a full
  X11 session, and a game in a separate process namespace would not be recognized.
  **Wayland** does not tell applications which window is active, so there the windows stay up
  and the setting is disabled.
- **Window keys only over the game:** the two window keys are released over other programs,
  whether or not Dota runs. Checked on Windows with isolated data. On Linux the desktop portal's
  shortcuts are global by design, so only the X11 key-grab fallback follows the rule, and that
  path has not been run on a desktop; on **Wayland** the active window is unknown, so the keys
  work everywhere and the setting is disabled.
- **Panel keys over the game:** on Windows the analysis panel keys are bound globally while the
  match window is up over the game, so they page it without a click, and away from the game a
  click activates the windows. Checked live with Dota on Windows. On Linux they still need the
  match window to have the keyboard: the desktop portal binds shortcuts once, not per window
  state, and the X11 fallback has not been extended.
- **Recorded matches** have no damage, net worth or game mode until a provider has the
  match; participant GSI does not send them.
- **Parties** are inferred from the 20 latest public matches of each player (STRATZ through the
  statistics service): STRATZ has no party data for a match in progress, and records it for
  only part of past matches. Friends who queue together rarely, or players with private
  profiles and no public teammate, are not marked; an older statistics service shows none.
- **Profile filters:** party size and season need data the app does not load. Older history
  loads with a button, not by numbered pages.
- **Performance points:** the profile shows STRATZ IMP per match; there is no own
  performance score yet.

## Planned

- An own performance score per match, scored against position and bracket averages.
- Replay parsing, so statistics of all ten players are available without waiting for
  providers. It needs a replay source and a demo parser checked against the current game.
- Visual decisions still open: best-of-match marks in the history table and colour families
  for statistics.

Report problems and proposals through the issue templates; see
[contributing](../CONTRIBUTING.md).
