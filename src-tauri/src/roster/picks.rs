//! Draft-only contract: no names or account IDs and no dependency on a full roster.
use serde_json::{json, Value};
use std::collections::BTreeSet;

#[derive(Clone, Debug, PartialEq)]
pub(super) struct Context {
    pub match_id: u64,
    pub phase: String,
    pub team: u8,
    pub hero: Option<u32>,
}
impl Context {
    pub fn fresh(v: &Value, now_ms: i64) -> Option<Self> {
        let age = now_ms.checked_sub(v["receivedAt"].as_i64()?)?;
        if !(0..15_000).contains(&age) || v["mode"] != "player" {
            return None;
        }
        let phase = v["gameState"].as_str()?;
        phase_number(phase)?;
        let own = v["players"]
            .as_array()?
            .iter()
            .find(|p| p["key"] == "self")?;
        let team = match own["team"].as_str()? {
            "radiant" => 2,
            "dire" => 3,
            _ => return None,
        };
        Some(Self {
            match_id: v["matchId"].as_str()?.parse().ok().filter(|id| *id > 0)?,
            phase: phase.into(),
            team,
            hero: own["heroId"]
                .as_u64()
                .and_then(|id| u32::try_from(id).ok())
                .filter(|id| *id > 0 && *id < 1001),
        })
    }
}
pub(super) fn phase_number(phase: &str) -> Option<u32> {
    Some(match phase {
        // Loading: no picks yet, but bans and role-queue roles are already set.
        "DOTA_GAMERULES_STATE_WAIT_FOR_PLAYERS_TO_LOAD" => 1,
        "DOTA_GAMERULES_STATE_HERO_SELECTION" => 2,
        "DOTA_GAMERULES_STATE_STRATEGY_TIME" => 3,
        "DOTA_GAMERULES_STATE_PRE_GAME" => 4,
        "DOTA_GAMERULES_STATE_GAME_IN_PROGRESS" => 5,
        "DOTA_GAMERULES_STATE_TEAM_SHOWCASE" => 8,
        _ => return None,
    })
}
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Pick {
    pub slot: u32,
    pub team: u8,
    pub hero: u32,
}
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Lane {
    pub slot: u32,
    pub team: u8,
    /// ELaneSelectionFlags; combinations remain ambiguous, not a guessed position.
    pub flags: u8,
}
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Slot {
    pub slot: u32,
    pub team: u8,
    pub team_slot: i32,
}
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Snapshot {
    pub match_id: u64,
    pub phase: u32,
    pub picks: Vec<Pick>,
    /// Bans carry no team: All Pick/Turbo votes and captains' bans alike.
    pub bans: Vec<u32>,
    pub hovers: Vec<Pick>,
    pub lanes: Vec<Lane>,
    pub slots: Vec<Slot>,
    /// Captains Mode or Captains Draft: the captains' turn and team picks.
    pub captains: Option<Captains>,
}

/// Captains Mode and Captains Draft let a captain pick for the team before any player owns
/// a hero, so those picks have no player slot. Everything here is on the game's own draft
/// screen for both teams: whose turn it is, the bans and the picks.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) enum CaptainsMode {
    Mode,
    Draft,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) enum Turn {
    /// Intro or choosing captains: nothing banned or picked yet.
    Waiting,
    /// The n-th ban of the draft, from 1.
    Ban(u8),
    /// The n-th captain pick of the draft, from 1.
    Pick(u8),
    /// All ten heroes picked; players take theirs from the team's picks.
    Assign,
}
/// `DOTA_HeroPickState` values of the December 2026 build, checked offline against the
/// installed client schema by `installed_client_dll_schema`. A renumbering cannot pass
/// `Captains::consistent`, so it fails closed instead of misreading the draft.
pub(super) fn captains_turn(state: u32) -> Option<(CaptainsMode, Turn)> {
    use CaptainsMode::{Draft, Mode};
    Some(match state {
        5 | 6 => (Mode, Turn::Waiting),
        7..=20 => (Mode, Turn::Ban((state - 6) as u8)),
        21..=30 => (Mode, Turn::Pick((state - 20) as u8)),
        31 => (Mode, Turn::Assign),
        35 | 36 => (Draft, Turn::Waiting),
        37..=42 => (Draft, Turn::Ban((state - 36) as u8)),
        43..=52 => (Draft, Turn::Pick((state - 42) as u8)),
        53 => (Draft, Turn::Assign),
        _ => return None,
    })
}
pub(super) const CAPTAIN_PICKS: usize = 10;
#[derive(Clone, Debug, PartialEq)]
pub(super) struct TeamPick {
    /// Slot in `m_SelectedHeroes`, from 0. Not the draft order: a live lobby (December 2026)
    /// kept each side's picks together, so the slot is logged but never interpreted.
    pub index: u8,
    pub hero: u32,
    /// 2 or 3 once the pick was seen landing on a side's turn; 0 when it was not.
    pub team: u8,
    /// The order the picks were seen in, from 1; 0 until `CaptainTeams` has seen it.
    pub order: u8,
}
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Captains {
    pub mode: CaptainsMode,
    pub turn: Turn,
    /// The team on turn, 2 or 3; 0 between turns.
    pub active_team: u8,
    /// Captains' bans with their array slot; a ban missed on time adds nothing.
    pub bans: Vec<(u8, u32)>,
    pub picks: Vec<TeamPick>,
}
impl Captains {
    /// Whether the filled bans and picks fit the turn: no more bans than steps before the
    /// current one (a ban may time out empty), and exactly the picks before it (a pick that
    /// times out is random, never empty).
    pub fn consistent(&self) -> bool {
        let max_bans = match self.mode {
            CaptainsMode::Mode => 14,
            CaptainsMode::Draft => 6,
        };
        let (bans, picks) = (self.bans.len(), self.picks.len());
        let heroes: BTreeSet<u32> = self
            .bans
            .iter()
            .map(|(_, hero)| *hero)
            .chain(self.picks.iter().map(|pick| pick.hero))
            .collect();
        heroes.len() == bans + picks
            && heroes.iter().all(|hero| (1..=1000).contains(hero))
            && bans <= max_bans
            && [0, 2, 3].contains(&self.active_team)
            && match self.turn {
                Turn::Waiting => bans == 0 && picks == 0,
                Turn::Ban(n) => n as usize <= max_bans && bans < n as usize,
                Turn::Pick(n) => picks + 1 == n as usize,
                Turn::Assign => picks == CAPTAIN_PICKS,
            }
    }
}

/// The side behind each captain pick. The arrays do not say who picked a hero, so a hero
/// that appears belongs to the side that was on a pick turn in the read before. A hero seen
/// on the first read, or several new at once (reads missed), takes the side of its half of
/// the array, unless a pick seen on its turn contradicted the halves; then it stays side 0.
#[derive(Default)]
pub(super) struct CaptainTeams {
    match_id: u64,
    /// Heroes in the order they appeared, with their side.
    seen: Vec<(u32, u8)>,
    /// The side on a pick turn in the previous read, else 0.
    picking: u8,
    started: bool,
    /// A pick seen on its turn sat in the other side's half: sides come from turns only.
    halves_differ: bool,
}
impl CaptainTeams {
    pub fn apply(&mut self, snapshot: &mut Snapshot) {
        if self.match_id != snapshot.match_id {
            *self = Self {
                match_id: snapshot.match_id,
                ..Self::default()
            };
        }
        let Some(captains) = snapshot.captains.as_mut() else {
            return;
        };
        let new: Vec<u32> = captains
            .picks
            .iter()
            .map(|pick| pick.hero)
            .filter(|hero| !self.seen.iter().any(|(seen, _)| seen == hero))
            .collect();
        let team = if self.started && new.len() == 1 {
            self.picking
        } else {
            0
        };
        self.seen.extend(new.into_iter().map(|hero| (hero, team)));
        self.started = true;
        self.picking = match (captains.turn, captains.active_team) {
            (Turn::Pick(_), team @ (2 | 3)) => team,
            _ => 0,
        };
        // Each side's picks have their own half of the array (0..4 Radiant, 5..9 Dire in
        // three live lobbies). The half names the side of picks made before the reader saw
        // them, as long as every pick it saw on its turn agrees.
        let half = |index: u8| match index {
            0..=4 => 2,
            5..=9 => 3,
            _ => 0,
        };
        for pick in &captains.picks {
            if let Some((_, team)) = self.seen.iter().find(|(hero, _)| *hero == pick.hero) {
                if *team != 0 && *team != half(pick.index) {
                    self.halves_differ = true;
                }
            }
        }
        for pick in &mut captains.picks {
            if let Some(at) = self.seen.iter().position(|(hero, _)| *hero == pick.hero) {
                pick.team = match (self.seen[at].1, self.halves_differ) {
                    (0, false) => half(pick.index),
                    (team, _) => team,
                };
                pick.order = at as u8 + 1;
            }
        }
        captains.picks.sort_by_key(|pick| pick.order);
    }
}
pub(super) const MAX_BANS: usize = 24;
/// Why the latest draft read was rejected as "incomplete". Diagnostics only: the
/// status string the UI sees stays the same.
static INCOMPLETE_REASON: std::sync::Mutex<Option<&'static str>> = std::sync::Mutex::new(None);
pub(super) fn incomplete(reason: &'static str) -> &'static str {
    if let Ok(mut slot) = INCOMPLETE_REASON.lock() {
        *slot = Some(reason);
    }
    "incomplete"
}
/// Records `reason` only when `error` is the generic "incomplete".
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub(super) fn tag(error: &'static str, reason: &'static str) -> &'static str {
    if error == "incomplete" {
        incomplete(reason)
    } else {
        error
    }
}
pub(super) fn take_incomplete_reason() -> Option<&'static str> {
    INCOMPLETE_REASON.lock().ok()?.take()
}
/// Values the reader tolerated instead of rejecting the draft (hero IDs and raw
/// numbers only), so the log shows what the game actually held.
static NOTES: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub(super) fn note(detail: String) {
    if let Ok(mut notes) = NOTES.lock() {
        if !notes.contains(&detail) && notes.len() < 16 {
            notes.push(detail);
        }
    }
}
pub(super) fn take_notes() -> Vec<String> {
    NOTES
        .lock()
        .map(|mut notes| std::mem::take(&mut *notes))
        .unwrap_or_default()
}
impl Snapshot {
    pub fn matches(&self, ctx: &Context) -> bool {
        self.mismatch(ctx).is_none()
    }
    /// The first failed consistency check, named for the diagnostic log.
    pub fn mismatch(&self, ctx: &Context) -> Option<&'static str> {
        fn unique<T: Ord>(items: impl Iterator<Item = T>, len: usize) -> bool {
            items.collect::<BTreeSet<_>>().len() == len
        }
        let per_team = |rows: &[Pick]| {
            [2, 3]
                .iter()
                .all(|team| rows.iter().filter(|p| p.team == *team).count() <= 5)
        };
        let captain_picks = self.captains.as_ref().is_none_or(|captains| {
            captains.consistent()
                && captains.picks.iter().all(|pick| {
                    [0, 2, 3].contains(&pick.team)
                        && !self.bans.contains(&pick.hero)
                        // A player who took the hero is on the team that picked it.
                        && self.picks.iter().all(|own| {
                            own.hero != pick.hero || pick.team == 0 || own.team == pick.team
                        })
                })
                && [2, 3]
                    .iter()
                    .all(|team| captains.picks.iter().filter(|p| p.team == *team).count() <= 5)
        });
        let checks: [(&'static str, bool); 19] = [
            ("captain picks", captain_picks),
            ("match id", self.match_id == ctx.match_id),
            ("phase", Some(self.phase) == phase_number(&ctx.phase)),
            ("pick count", self.picks.len() <= 10),
            (
                "pick values",
                self.picks.iter().all(|p| {
                    p.slot < 64 && [2, 3].contains(&p.team) && (1..=1000).contains(&p.hero)
                }),
            ),
            (
                "pick slots unique",
                unique(self.picks.iter().map(|p| p.slot), self.picks.len()),
            ),
            (
                "pick heroes unique",
                unique(self.picks.iter().map(|p| p.hero), self.picks.len()),
            ),
            ("picks per team", per_team(&self.picks)),
            (
                "ban values",
                self.bans.len() <= MAX_BANS
                    && self.bans.iter().all(|h| (1..=1000).contains(h))
                    && unique(self.bans.iter(), self.bans.len()),
            ),
            (
                "banned hero picked",
                self.bans
                    .iter()
                    .all(|h| self.picks.iter().all(|p| p.hero != *h)),
            ),
            (
                "hover values",
                self.hovers.len() <= 10
                    && self.hovers.iter().all(|p| {
                        p.slot < 64
                            && [2, 3].contains(&p.team)
                            && (1..=1000).contains(&p.hero)
                            && !self.picks.iter().any(|pick| pick.hero == p.hero)
                    }),
            ),
            (
                "hover slots unique",
                unique(self.hovers.iter().map(|p| p.slot), self.hovers.len()),
            ),
            ("hovers per team", per_team(&self.hovers)),
            (
                "lane values",
                self.lanes.len() <= 10
                    && self.lanes.iter().all(|p| {
                        p.slot < 64 && [2, 3].contains(&p.team) && p.flags > 0 && p.flags & !31 == 0
                    }),
            ),
            (
                "lane slots unique",
                unique(self.lanes.iter().map(|p| p.slot), self.lanes.len()),
            ),
            (
                "slot values",
                self.slots.len() <= 10
                    && self.slots.iter().all(|p| {
                        p.slot < 64 && [2, 3].contains(&p.team) && (-1..=4).contains(&p.team_slot)
                    }),
            ),
            (
                "slot slots unique",
                unique(self.slots.iter().map(|p| p.slot), self.slots.len()),
            ),
            (
                "slots per team",
                [2, 3]
                    .iter()
                    .all(|team| self.slots.iter().filter(|p| p.team == *team).count() <= 5),
            ),
            (
                // GSI shows a locked hero before a blind round reveals it in memory,
                // so the cross-check starts once hero selection is over.
                "own GSI hero not picked",
                ctx.phase == "DOTA_GAMERULES_STATE_HERO_SELECTION"
                    || ctx.hero.is_none_or(|hero| {
                        self.picks
                            .iter()
                            .any(|p| p.team == ctx.team && p.hero == hero)
                    }),
            ),
        ];
        checks.iter().find(|(_, ok)| !ok).map(|(name, _)| *name)
    }
}
/// Lanes the game itself shows at this phase. Role queue shows the enemies' roles only once
/// hero selection is over; until then, through loading and hero selection, only the local
/// player's team keeps its lanes. Memory holds every player's lane, so this is the fair-play
/// boundary: enemy roles never reach the page before the game reveals them.
fn visible_lanes<'a>(lanes: &'a [Lane], ctx: &Context) -> impl Iterator<Item = &'a Lane> {
    let (selecting, team) = (matches!(phase_number(&ctx.phase), Some(1 | 2)), ctx.team);
    lanes
        .iter()
        .filter(move |lane| !selecting || lane.team == team)
}
fn side(team: u8) -> Value {
    match team {
        2 => json!("radiant"),
        3 => json!("dire"),
        _ => Value::Null,
    }
}
/// `{mode, turn: {kind, number}, activeTeam, picks: [{order, heroId, team}]}`; a pick's team
/// is null when the reader did not see its turn. Captains' bans are in the draft's `bans`.
fn captains_json(captains: &Captains) -> Value {
    let (kind, number) = match captains.turn {
        Turn::Waiting => ("waiting", None),
        Turn::Ban(n) => ("ban", Some(n)),
        Turn::Pick(n) => ("pick", Some(n)),
        Turn::Assign => ("assign", None),
    };
    json!({
        "mode": match captains.mode {
            CaptainsMode::Mode => "captains-mode",
            CaptainsMode::Draft => "captains-draft",
        },
        "turn": {"kind": kind, "number": number},
        "activeTeam": side(captains.active_team),
        "picks": captains.picks.iter().map(|p| json!({
            "order": p.order, "heroId": p.hero, "team": side(p.team)
        })).collect::<Vec<_>>(),
    })
}
pub(super) fn finish_poll(
    mut current: Value,
    requested: Option<&Context>,
    result: Result<Snapshot, &'static str>,
    now_ms: i64,
) -> Value {
    let Some(requested) = requested else {
        return current;
    };
    match Context::fresh(&current, now_ms) {
        Some(now) if &now == requested => {}
        // GSI moved on during the read, e.g. to Strategy Time: the result belongs to the old
        // phase, but the match goes on, so `carry` keeps its draft until the next read.
        Some(now) if now.match_id == requested.match_id => {
            current["draftStatus"] = json!("retrying");
            return current;
        }
        Some(_) => return current,
        None => return current,
    }
    match result {
        Ok(snapshot) if snapshot.matches(requested) => {
            current["draftStatus"] = json!("ready");
            current["draft"] = json!({
                "matchId": snapshot.match_id.to_string(), "gameState": requested.phase,
                "source": "native", "observedAt": now_ms,
                "picks": snapshot.picks.iter().map(|p| json!({
                    "slot":p.slot, "heroId":p.hero, "team":if p.team==2 {"radiant"} else {"dire"}
                })).collect::<Vec<_>>(),
                "hovers": snapshot.hovers.iter().map(|p| json!({
                    "slot":p.slot, "heroId":p.hero, "team":if p.team==2 {"radiant"} else {"dire"}
                })).collect::<Vec<_>>(),
                "lanes": visible_lanes(&snapshot.lanes, requested).map(|p| json!({
                    "slot":p.slot, "flags":p.flags, "team":if p.team==2 {"radiant"} else {"dire"}
                })).collect::<Vec<_>>(),
                "slots": snapshot.slots.iter().map(|p| json!({
                    "slot":p.slot, "teamSlot":p.team_slot, "team":if p.team==2 {"radiant"} else {"dire"}
                })).collect::<Vec<_>>(),
                "bans": snapshot.bans
            });
            if let Some(captains) = &snapshot.captains {
                current["draft"]["captains"] = captains_json(captains);
            }
        }
        Ok(snapshot) => {
            if let Some(reason) = snapshot.mismatch(requested) {
                incomplete(reason);
            }
            current["draftStatus"] = json!("incomplete");
        }
        Err(status) => current["draftStatus"] = json!(status),
    }
    current
}

/// Statuses of a single failed read while the match is still running: a blind pick
/// round, a phase switch seen in memory before GSI, an unstable or reset read.
pub(super) const TRANSIENT: [&str; 4] = ["incomplete", "match-mismatch", "retrying", "unavailable"];

/// Keep the draft for the match: once read, picks,
/// bans, lanes and slots do not vanish because one later read failed. The last
/// confirmed draft is republished with `held` set to the failed status; hovers are
/// dropped because they go stale within seconds. A new match id never inherits.
pub(super) fn carry(mut current: Value, previous: &Value, now_ms: i64) -> Value {
    let kept = &previous["draft"];
    let same_match = kept["source"] == "native"
        && kept["matchId"].is_string()
        && kept["matchId"] == current["matchId"]
        && current["mode"] == "player";
    if !same_match {
        return current;
    }
    if current["draftStatus"] == "ready" {
        // Bans are announced once; a momentarily empty list must not erase them.
        let empty = current["draft"]["bans"]
            .as_array()
            .is_some_and(Vec::is_empty);
        if empty && kept["bans"].as_array().is_some_and(|bans| !bans.is_empty()) {
            current["draft"]["bans"] = kept["bans"].clone();
        }
        // So are captains' picks once hero selection is over: the pick state can leave the
        // captains' range while players still own only some of the team's heroes. During
        // hero selection a read without them means they did not fit; an old turn is wrong.
        if current["draft"].get("captains").is_none()
            && kept["captains"].is_object()
            && current["gameState"] != "DOTA_GAMERULES_STATE_HERO_SELECTION"
        {
            current["draft"]["captains"] = kept["captains"].clone();
        }
        return current;
    }
    let Some(status) = current["draftStatus"]
        .as_str()
        .filter(|s| TRANSIENT.contains(s))
    else {
        return current;
    };
    let mut draft = kept.clone();
    draft["held"] = json!(status);
    draft["gameState"] = current["gameState"].clone();
    draft["observedAt"] = json!(now_ms);
    draft["hovers"] = json!([]);
    current["draft"] = draft;
    current["draftStatus"] = json!("ready");
    current
}

#[cfg(test)]
mod tests {
    use super::*;
    fn gsi() -> Value {
        json!({"mode":"player","matchId":"123","gameState":"DOTA_GAMERULES_STATE_HERO_SELECTION",
            "receivedAt":1000,"players":[{"key":"self","team":"dire"}]})
    }
    fn picks_len_limit() -> usize {
        MAX_BANS + 1
    }
    fn snapshot() -> Snapshot {
        Snapshot {
            match_id: 123,
            phase: 2,
            picks: vec![
                Pick {
                    slot: 0,
                    team: 2,
                    hero: 1,
                },
                Pick {
                    slot: 5,
                    team: 3,
                    hero: 2,
                },
            ],
            bans: vec![14],
            hovers: vec![],
            lanes: vec![],
            slots: vec![],
            captains: None,
        }
    }
    #[test]
    fn anonymous_picks_do_not_create_profiles_and_replace_removed_picks() {
        let raw = gsi();
        let ctx = Context::fresh(&raw, 1001).unwrap();
        let out = finish_poll(raw.clone(), Some(&ctx), Ok(snapshot()), 1001);
        assert_eq!(out["players"], raw["players"]);
        assert_eq!(out["draft"]["picks"].as_array().unwrap().len(), 2);
        assert!(!out["draft"].to_string().contains("accountId"));
        assert_eq!(out["draft"]["bans"], json!([14]));
        for bans in [vec![1], vec![14, 14], vec![0], vec![7; picks_len_limit()]] {
            let bad = Snapshot { bans, ..snapshot() };
            assert!(!bad.matches(&ctx));
        }
        let empty = Snapshot {
            picks: vec![],
            ..snapshot()
        };
        let out = finish_poll(raw.clone(), Some(&ctx), Ok(empty), 1002);
        assert_eq!(out["draft"]["picks"], json!([]));
        let out = finish_poll(raw, Some(&ctx), Err("unavailable"), 1003);
        assert!(out["draft"].is_null());
    }
    #[test]
    fn serializes_intentions_separately_without_confirming_a_hover() {
        let raw = gsi();
        let ctx = Context::fresh(&raw, 1001).unwrap();
        let mut snapshot = snapshot();
        snapshot.hovers.push(Pick {
            slot: 6,
            team: 3,
            hero: 74,
        });
        snapshot.bans.push(74);
        snapshot.slots.push(Slot {
            slot: 6,
            team: 3,
            team_slot: 3,
        });
        snapshot.lanes.push(Lane {
            slot: 6,
            team: 3,
            flags: 24,
        });
        // GSI may report the own hero before the blind round reveals it: accepted
        // during hero selection, but the hover is never promoted to a pick.
        assert!(snapshot.matches(&Context {
            hero: Some(74),
            ..ctx.clone()
        }));
        assert!(snapshot.picks.iter().all(|p| p.hero != 74));
        let out = finish_poll(raw.clone(), Some(&ctx), Ok(snapshot), 1001);
        assert_eq!(out["players"], raw["players"]);
        assert_eq!(out["draft"]["picks"].as_array().unwrap().len(), 2);
        assert_eq!(
            out["draft"]["hovers"],
            json!([{"slot":6,"team":"dire","heroId":74}])
        );
        assert_eq!(
            out["draft"]["lanes"],
            json!([{"slot":6,"team":"dire","flags":24}])
        );
        assert_eq!(
            out["draft"]["slots"],
            json!([{"slot":6,"team":"dire","teamSlot":3}])
        );
        assert!(out["draft"]["bans"]
            .as_array()
            .unwrap()
            .contains(&json!(74)));
        for private in ["name", "accountId", "steamid"] {
            assert!(!out["draft"].to_string().contains(private));
        }
    }
    #[test]
    fn enemy_lanes_stay_hidden_until_hero_selection_ends() {
        let own = Lane {
            slot: 6,
            team: 3,
            flags: 4,
        };
        let enemy = Lane {
            slot: 1,
            team: 2,
            flags: 16,
        };
        for (phase, number, enemy_visible) in [
            ("DOTA_GAMERULES_STATE_WAIT_FOR_PLAYERS_TO_LOAD", 1, false),
            ("DOTA_GAMERULES_STATE_HERO_SELECTION", 2, false),
            ("DOTA_GAMERULES_STATE_STRATEGY_TIME", 3, true),
            ("DOTA_GAMERULES_STATE_GAME_IN_PROGRESS", 5, true),
        ] {
            let mut raw = gsi();
            raw["gameState"] = json!(phase);
            let ctx = Context::fresh(&raw, 1001).unwrap();
            let read = Snapshot {
                phase: number,
                lanes: vec![enemy.clone(), own.clone()],
                // The own GSI hero check starts after hero selection; keep it satisfied.
                picks: vec![],
                ..snapshot()
            };
            let ctx = Context { hero: None, ..ctx };
            let out = finish_poll(raw, Some(&ctx), Ok(read), 1001);
            let mut expected = vec![json!({"slot":6,"team":"dire","flags":4})];
            if enemy_visible {
                expected.insert(0, json!({"slot":1,"team":"radiant","flags":16}));
            }
            assert_eq!(out["draft"]["lanes"], json!(expected), "{phase}");
        }
    }
    #[test]
    fn rejects_late_other_match_phase_team_and_stale_results() {
        let raw = gsi();
        let ctx = Context::fresh(&raw, 1001).unwrap();
        for (field, value) in [
            ("matchId", json!("124")),
            ("gameState", json!("DOTA_GAMERULES_STATE_STRATEGY_TIME")),
            ("mode", json!("spectator")),
        ] {
            let mut next = raw.clone();
            next[field] = value;
            let mut out = finish_poll(next.clone(), Some(&ctx), Ok(snapshot()), 1002);
            // The late read is never applied; within the same match it only asks to hold.
            if field == "gameState" {
                assert_eq!(out["draftStatus"], "retrying");
                out.as_object_mut().unwrap().remove("draftStatus");
            }
            assert_eq!(out, next);
        }
        assert_eq!(
            finish_poll(raw.clone(), Some(&ctx), Ok(snapshot()), 16000),
            raw
        );
        // Role-queue roles are already set while players load.
        let mut loading = raw.clone();
        loading["gameState"] = json!("DOTA_GAMERULES_STATE_WAIT_FOR_PLAYERS_TO_LOAD");
        assert_eq!(
            Context::fresh(&loading, 1001).map(|ctx| phase_number(&ctx.phase)),
            Some(Some(1))
        );
        for phase in [
            "DOTA_GAMERULES_STATE_POST_GAME",
            "DOTA_GAMERULES_STATE_INIT",
        ] {
            let mut next = raw.clone();
            next["gameState"] = json!(phase);
            assert!(Context::fresh(&next, 1001).is_none());
        }
        let mut next = raw.clone();
        next["players"][0]["team"] = json!("radiant");
        let out = finish_poll(next.clone(), Some(&ctx), Ok(snapshot()), 1002);
        assert!(out["draft"].is_null());
        assert_eq!(out["draftStatus"], "retrying");
        let mut next = raw;
        next["matchId"] = json!("0");
        assert!(Context::fresh(&next, 1001).is_none());
    }
    #[test]
    fn validates_slots_teams_heroes_and_selected_self() {
        let ctx = Context::fresh(&gsi(), 1001).unwrap();
        assert!(snapshot().matches(&ctx));
        let mut s = snapshot();
        s.picks[1].slot = 0;
        assert!(!s.matches(&ctx));
        let mut s = snapshot();
        s.picks[1].hero = 1;
        assert!(!s.matches(&ctx));
        let mut s = snapshot();
        s.picks[1].hero = 0;
        assert!(!s.matches(&ctx));
        let mut s = snapshot();
        s.picks[1].team = 1;
        assert!(!s.matches(&ctx));
        let mut s = snapshot();
        s.phase = 3;
        assert!(!s.matches(&ctx));
        let mut s = snapshot();
        s.picks = (0..6)
            .map(|slot| Pick {
                slot,
                team: 2,
                hero: slot + 1,
            })
            .collect();
        assert!(!s.matches(&ctx));
        assert!(snapshot().matches(&Context {
            hero: Some(2),
            ..ctx.clone()
        }));
        // During hero selection a locked-but-unrevealed own hero is expected.
        assert!(snapshot().matches(&Context {
            hero: Some(3),
            ..ctx.clone()
        }));
        let mut later = snapshot();
        later.phase = 3;
        assert!(!later.matches(&Context {
            hero: Some(3),
            phase: "DOTA_GAMERULES_STATE_STRATEGY_TIME".into(),
            ..ctx
        }));
    }
    #[test]
    fn carry_keeps_the_match_draft_through_transient_failures() {
        let ctx = Context::fresh(&gsi(), 1001).unwrap();
        let ready = finish_poll(gsi(), Some(&ctx), Ok(snapshot()), 1001);
        assert_eq!(ready["draftStatus"], "ready");
        // A blind round or phase switch: the confirmed draft stays, hovers go.
        for status in ["incomplete", "match-mismatch", "retrying", "unavailable"] {
            let failed = finish_poll(gsi(), Some(&ctx), Err(status), 1002);
            let out = carry(failed, &ready, 1002);
            assert_eq!(out["draftStatus"], "ready");
            assert_eq!(out["draft"]["held"], status);
            assert_eq!(out["draft"]["picks"], ready["draft"]["picks"]);
            assert_eq!(out["draft"]["bans"], ready["draft"]["bans"]);
            assert_eq!(out["draft"]["hovers"], json!([]));
            assert_eq!(out["draft"]["observedAt"], 1002);
            // Holding twice in a row keeps the same draft.
            let again = carry(
                finish_poll(gsi(), Some(&ctx), Err(status), 1003),
                &out,
                1003,
            );
            assert_eq!(again["draft"]["picks"], ready["draft"]["picks"]);
        }
        // A real failure is shown, not hidden.
        let out = carry(
            finish_poll(gsi(), Some(&ctx), Err("not-running"), 1002),
            &ready,
            1002,
        );
        assert_eq!(out["draftStatus"], "not-running");
        // Another match never inherits the draft.
        let mut other = gsi();
        other["matchId"] = json!("999");
        let out = carry(other.clone(), &ready, 1002);
        assert!(out["draft"].is_null());
        // A fresh read wins, but an empty ban list does not erase known bans.
        let mut empty = snapshot();
        empty.bans.clear();
        let out = carry(
            finish_poll(gsi(), Some(&ctx), Ok(empty), 1002),
            &ready,
            1002,
        );
        assert!(out["draft"]["held"].is_null());
        assert_eq!(out["draft"]["bans"], ready["draft"]["bans"]);
    }
    #[test]
    fn a_phase_change_during_the_read_keeps_the_draft() {
        let ctx = Context::fresh(&gsi(), 1001).unwrap();
        let ready = finish_poll(gsi(), Some(&ctx), Ok(snapshot()), 1001);
        // Observed live: Hero Selection was requested, Strategy Time arrived meanwhile.
        let mut moved = gsi();
        moved["gameState"] = json!("DOTA_GAMERULES_STATE_STRATEGY_TIME");
        let out = carry(
            finish_poll(moved.clone(), Some(&ctx), Err("match-mismatch"), 1002),
            &ready,
            1002,
        );
        assert_eq!(out["draftStatus"], "ready");
        assert_eq!(out["draft"]["held"], "retrying");
        assert_eq!(out["draft"]["picks"], ready["draft"]["picks"]);
        assert_eq!(
            out["draft"]["gameState"],
            "DOTA_GAMERULES_STATE_STRATEGY_TIME"
        );
        // Stale GSI still clears it, and another match still does not inherit it.
        let mut stale = moved.clone();
        stale["receivedAt"] = json!(0);
        let out = carry(
            finish_poll(stale, Some(&ctx), Ok(snapshot()), 20_000),
            &ready,
            20_000,
        );
        assert!(out["draft"].is_null());
        moved["matchId"] = json!("999");
        let out = carry(
            finish_poll(moved, Some(&ctx), Ok(snapshot()), 1002),
            &ready,
            1002,
        );
        assert!(out["draft"].is_null());
    }
    #[test]
    fn mismatch_names_the_failed_check_for_the_log() {
        let ctx = Context::fresh(&gsi(), 1001).unwrap();
        assert_eq!(snapshot().mismatch(&ctx), None);
        let mut s = snapshot();
        s.phase = 3;
        assert_eq!(s.mismatch(&ctx), Some("phase"));
        let mut s = snapshot();
        s.picks[1].slot = 0;
        assert_eq!(s.mismatch(&ctx), Some("pick slots unique"));
        let other = Context {
            hero: Some(3),
            phase: "DOTA_GAMERULES_STATE_STRATEGY_TIME".into(),
            ..ctx
        };
        let mut later = snapshot();
        later.phase = 3;
        assert_eq!(later.mismatch(&other), Some("own GSI hero not picked"));
        // The shared reason slot is not asserted: tests run in parallel.
        assert_eq!(incomplete("phase"), "incomplete");
        assert_eq!(tag("retrying", "unused"), "retrying");
    }

    /// A made-up Captains Mode order (14 bans, 10 picks, five a team): the reader must not
    /// depend on the real order, which changes between patches.
    const CM_ORDER: [(bool, u8); 24] = {
        const B: bool = false;
        const P: bool = true;
        [
            (B, 2),
            (B, 3),
            (B, 3),
            (B, 2),
            (B, 3),
            (B, 3),
            (B, 2),
            (P, 2),
            (P, 3),
            (B, 2),
            (B, 2),
            (B, 3),
            (P, 3),
            (P, 2),
            (P, 2),
            (P, 3),
            (P, 3),
            (P, 2),
            (B, 2),
            (B, 3),
            (B, 3),
            (B, 2),
            (P, 2),
            (P, 3),
        ]
    };
    /// The draft as memory holds it while step `at` (from 0) is on turn; 24 is the
    /// assignment after the last pick. Bans are heroes 101.., the n-th pick is hero n. As in
    /// a live lobby, each side's picks sit together in the array (Radiant 0.., Dire 5..),
    /// so the array order is not the draft order.
    fn captains_step(at: usize) -> Snapshot {
        let (mut bans, mut team_picks) = (Vec::new(), Vec::new());
        let mut per_team = [0u8; 2];
        for (is_pick, team) in &CM_ORDER[..at] {
            if *is_pick {
                let side = (*team - 2) as usize;
                team_picks.push(TeamPick {
                    index: side as u8 * 5 + per_team[side],
                    hero: team_picks.len() as u32 + 1,
                    team: 0,
                    order: 0,
                });
                per_team[side] += 1;
            } else {
                bans.push((bans.len() as u8, 101 + bans.len() as u32));
            }
        }
        team_picks.sort_by_key(|pick| pick.index);
        let (turn, active_team) = match CM_ORDER.get(at) {
            Some((true, team)) => (Turn::Pick(team_picks.len() as u8 + 1), *team),
            Some((false, team)) => (Turn::Ban(bans.len() as u8 + 1), *team),
            None => (Turn::Assign, 0),
        };
        Snapshot {
            match_id: 123,
            phase: 2,
            picks: vec![],
            bans: bans.iter().map(|(_, hero)| *hero).collect(),
            hovers: vec![],
            lanes: vec![],
            slots: vec![],
            captains: Some(Captains {
                mode: CaptainsMode::Mode,
                turn,
                active_team,
                bans,
                picks: team_picks,
            }),
        }
    }

    #[test]
    fn captains_mode_sequence_attributes_every_pick_to_its_team() {
        let ctx = Context::fresh(&gsi(), 1001).unwrap();
        let mut teams = CaptainTeams::default();
        let expected: Vec<u8> = CM_ORDER
            .iter()
            .filter(|(is_pick, _)| *is_pick)
            .map(|(_, team)| *team)
            .collect();
        for at in 0..=CM_ORDER.len() {
            // The worker reads several times per turn.
            for _ in 0..3 {
                let mut read = captains_step(at);
                assert!(read.captains.as_ref().unwrap().consistent(), "step {at}");
                teams.apply(&mut read);
                assert_eq!(read.mismatch(&ctx), None, "step {at}");
                let captains = read.captains.unwrap();
                // Picks come out in draft order whatever their slots.
                assert!(captains
                    .picks
                    .iter()
                    .enumerate()
                    .all(|(i, pick)| pick.hero == i as u32 + 1 && pick.order == i as u8 + 1));
                for pick in &captains.picks {
                    assert_eq!(pick.team, expected[pick.hero as usize - 1], "step {at}");
                }
            }
        }
        // After the draft every captain pick has a team and each team has five.
        let mut done = captains_step(CM_ORDER.len());
        teams.apply(&mut done);
        let out = finish_poll(gsi(), Some(&ctx), Ok(done), 1001);
        assert_eq!(out["draftStatus"], "ready");
        assert_eq!(out["draft"]["bans"].as_array().unwrap().len(), 14);
        let captains = &out["draft"]["captains"];
        assert_eq!(captains["mode"], "captains-mode");
        assert_eq!(captains["turn"], json!({"kind": "assign", "number": null}));
        for side in ["radiant", "dire"] {
            assert_eq!(
                captains["picks"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .filter(|p| p["team"] == side)
                    .count(),
                5
            );
        }
    }

    #[test]
    fn captain_picks_made_before_the_reader_started_take_the_side_of_their_half() {
        // Started on the fourth pick (step 13): picks 1-3 were never on turn for it.
        let mut teams = CaptainTeams::default();
        let mut read = captains_step(13);
        teams.apply(&mut read);
        let captains = read.captains.as_ref().unwrap();
        let sides: Vec<_> = captains.picks.iter().map(|p| (p.hero, p.team)).collect();
        assert_eq!(sides, vec![(1, 2), (2, 3), (3, 3)]);
        assert_eq!((captains.turn, captains.active_team), (Turn::Pick(4), 2));
        let ctx = Context::fresh(&gsi(), 1001).unwrap();
        let out = finish_poll(gsi(), Some(&ctx), Ok(read), 1001);
        let published = &out["draft"]["captains"];
        assert_eq!(published["turn"], json!({"kind": "pick", "number": 4}));
        assert_eq!(published["activeTeam"], "radiant");
        assert_eq!(published["picks"][1]["team"], "dire");
    }

    #[test]
    fn a_pick_outside_its_sides_half_leaves_sides_to_turns_for_the_match() {
        // Pick 1 is Radiant's on turn but lands in Dire's half.
        let moved = |at: usize| {
            let mut read = captains_step(at);
            for pick in &mut read.captains.as_mut().unwrap().picks {
                if pick.hero == 1 {
                    pick.index = 9;
                }
            }
            read
        };
        let mut teams = CaptainTeams::default();
        for at in 0..=8 {
            teams.apply(&mut moved(at));
        }
        // Picks 2-4 land between two reads: no turn names their side and the halves are
        // no longer trusted.
        let mut read = moved(14);
        teams.apply(&mut read);
        let mut sides: Vec<_> = read
            .captains
            .unwrap()
            .picks
            .iter()
            .map(|p| (p.hero, p.team))
            .collect();
        sides.sort();
        assert_eq!(sides, vec![(1, 2), (2, 0), (3, 0), (4, 0)]);
        // A new match trusts the halves again.
        let mut next = captains_step(13);
        next.match_id = 124;
        teams.apply(&mut next);
        assert!(next.captains.unwrap().picks.iter().all(|p| p.team != 0));
    }

    /// The first live Captains Mode lobby (December 2026, Radiant first, Dire's bans timed
    /// out): pick states, the side on turn and `m_SelectedHeroes` slots as the log showed them.
    #[test]
    fn live_lobby_layout_keeps_each_side_together_and_is_attributed_by_turn() {
        let read = |state: u32, team: u8, picks: &[(u8, u32)]| {
            let (mode, turn) = captains_turn(state).unwrap();
            Snapshot {
                match_id: 123,
                phase: 2,
                picks: vec![],
                bans: vec![16, 51, 38],
                hovers: vec![],
                lanes: vec![],
                slots: vec![],
                captains: Some(Captains {
                    mode,
                    turn,
                    active_team: team,
                    bans: vec![(0, 16), (1, 51), (2, 38)],
                    picks: picks
                        .iter()
                        .map(|(index, hero)| TeamPick {
                            index: *index,
                            hero: *hero,
                            team: 0,
                            order: 0,
                        })
                        .collect(),
                }),
            }
        };
        let mut teams = CaptainTeams::default();
        type Step = (u32, u8, &'static [(u8, u32)]);
        let steps: [Step; 6] = [
            (21, 2, &[]),
            (22, 3, &[(0, 18)]),
            (14, 2, &[(0, 18), (5, 137)]),
            (23, 2, &[(0, 18), (5, 137)]),
            (24, 3, &[(0, 18), (1, 13), (5, 137)]),
            (25, 3, &[(0, 18), (1, 13), (5, 137), (6, 2)]),
        ];
        let mut last = None;
        for (state, team, picks) in steps {
            let mut snapshot = read(state, team, picks);
            assert!(
                snapshot.captains.as_ref().unwrap().consistent(),
                "state {state}"
            );
            teams.apply(&mut snapshot);
            last = snapshot.captains;
        }
        let picks: Vec<_> = last
            .unwrap()
            .picks
            .iter()
            .map(|p| (p.hero, p.team))
            .collect();
        assert_eq!(picks, vec![(18, 2), (137, 3), (13, 2), (2, 3)]);
    }

    #[test]
    fn picks_landing_between_two_reads_take_the_side_of_their_half() {
        let mut teams = CaptainTeams::default();
        for at in 0..=8 {
            teams.apply(&mut captains_step(at));
        }
        // Reads missed from the second pick's turn to the fifth: three picks at once.
        let mut read = captains_step(14);
        teams.apply(&mut read);
        let mut picks: Vec<_> = read
            .captains
            .unwrap()
            .picks
            .iter()
            .map(|p| (p.hero, p.team))
            .collect();
        picks.sort();
        assert_eq!(picks, vec![(1, 2), (2, 3), (3, 3), (4, 2)]);
    }

    #[test]
    fn captain_picks_conflicting_with_players_or_bans_are_rejected() {
        let ctx = Context::fresh(&gsi(), 1001).unwrap();
        let mut teams = CaptainTeams::default();
        for at in 0..=9 {
            let mut read = captains_step(at);
            teams.apply(&mut read);
        }
        // Pick 1 was Radiant's; a Dire player owning that hero contradicts it.
        let mut read = captains_step(9);
        teams.apply(&mut read);
        read.picks.push(Pick {
            slot: 5,
            team: 3,
            hero: 1,
        });
        assert_eq!(read.mismatch(&ctx), Some("captain picks"));
        read.picks[0].team = 2;
        read.picks[0].slot = 0;
        assert_eq!(read.mismatch(&ctx), None, "the Radiant player took it");
        // A captain pick in the ban list.
        let mut read = captains_step(9);
        read.bans.push(2);
        assert_eq!(read.mismatch(&ctx), Some("captain picks"));
    }

    #[test]
    fn captains_part_is_omitted_outside_captains_drafts_and_carried_after_it() {
        let ctx = Context::fresh(&gsi(), 1001).unwrap();
        let plain = finish_poll(gsi(), Some(&ctx), Ok(snapshot()), 1001);
        assert!(plain["draft"].get("captains").is_none());
        let mut teams = CaptainTeams::default();
        let mut read = captains_step(24);
        teams.apply(&mut read);
        let previous = finish_poll(gsi(), Some(&ctx), Ok(read), 1001);
        // During hero selection a read without captains means they did not fit: an old turn
        // must not come back (live lobby: the title bar stuck on an early pick).
        let mut unfit = captains_step(24);
        unfit.captains = None;
        let current = finish_poll(gsi(), Some(&ctx), Ok(unfit), 1002);
        assert!(carry(current, &previous, 1002)["draft"]
            .get("captains")
            .is_none());
        // After hero selection the pick state leaves the captains' range: the picks are kept.
        let mut strategy = gsi();
        strategy["gameState"] = json!("DOTA_GAMERULES_STATE_STRATEGY_TIME");
        let later_ctx = Context::fresh(&strategy, 1002).unwrap();
        let mut later = captains_step(24);
        later.phase = 3;
        later.captains = None;
        let current = finish_poll(strategy, Some(&later_ctx), Ok(later), 1002);
        let carried = carry(current, &previous, 1002);
        assert_eq!(carried["draft"]["captains"], previous["draft"]["captains"]);
    }

    mod proptests {
        use super::*;
        use proptest::prelude::*;
        use std::collections::BTreeSet;

        #[derive(Debug)]
        struct DraftCase {
            snapshot: Snapshot,
            local_team: u8,
            phase_name: &'static str,
            phase_num: u32,
            own_hero: Option<u32>,
            expected_lanes: Vec<(u32, u8, u8)>,
        }

        fn draft_case() -> impl Strategy<Value = DraftCase> {
            let phase = prop_oneof![
                Just(("DOTA_GAMERULES_STATE_WAIT_FOR_PLAYERS_TO_LOAD", 1u32)),
                Just(("DOTA_GAMERULES_STATE_HERO_SELECTION", 2u32)),
                Just(("DOTA_GAMERULES_STATE_STRATEGY_TIME", 3u32)),
                Just(("DOTA_GAMERULES_STATE_PRE_GAME", 4u32)),
                Just(("DOTA_GAMERULES_STATE_GAME_IN_PROGRESS", 5u32)),
                Just(("DOTA_GAMERULES_STATE_TEAM_SHOWCASE", 8u32)),
            ];
            let slots = prop::sample::subsequence((0..64u32).collect::<Vec<_>>(), 10);
            let heroes = prop::sample::subsequence((1..=1000u32).collect::<Vec<_>>(), 34);
            let lane_flags = prop::collection::vec(prop::option::of(1u8..=31u8), 10);
            let ban_count = 0usize..=MAX_BANS;
            let local_team = prop_oneof![Just(2u8), Just(3u8)];
            let own_pick_idx = 0usize..5;
            let include_own_hero = prop::bool::ANY;

            (
                phase,
                slots,
                heroes,
                lane_flags,
                ban_count,
                local_team,
                own_pick_idx,
                include_own_hero,
            )
                .prop_map(
                    |(
                        (phase_name, phase_num),
                        slots,
                        heroes,
                        lane_flags,
                        ban_count,
                        local_team,
                        own_pick_idx,
                        include_own_hero,
                    )| {
                        let mut picks = Vec::with_capacity(10);
                        let mut draft_slots = Vec::with_capacity(10);
                        let mut lanes = Vec::new();
                        let mut expected_lanes = Vec::new();

                        for i in 0..10usize {
                            let team = if i < 5 { 2u8 } else { 3u8 };
                            let team_slot = (i % 5) as i32;
                            let slot = slots[i];
                            let hero = heroes[i];
                            picks.push(Pick { slot, team, hero });
                            draft_slots.push(Slot {
                                slot,
                                team,
                                team_slot,
                            });
                            if let Some(flags) = lane_flags[i] {
                                lanes.push(Lane { slot, team, flags });
                                expected_lanes.push((slot, team, flags));
                            }
                        }
                        let bans = heroes[10..10 + ban_count].to_vec();
                        let own_hero = include_own_hero.then(|| {
                            let offset = if local_team == 2 { 0 } else { 5 };
                            picks[offset + own_pick_idx].hero
                        });
                        let snapshot = Snapshot {
                            match_id: 9001,
                            phase: phase_num,
                            picks,
                            bans,
                            hovers: vec![],
                            lanes,
                            slots: draft_slots,
                            captains: None,
                        };
                        DraftCase {
                            snapshot,
                            local_team,
                            phase_name,
                            phase_num,
                            own_hero,
                            expected_lanes,
                        }
                    },
                )
        }

        proptest! {
            #![proptest_config(ProptestConfig::with_cases(256))]

            #[test]
            fn enemy_lanes_are_never_published_before_strategy_time(
                DraftCase {
                    snapshot,
                    local_team,
                    phase_name,
                    phase_num,
                    own_hero,
                    expected_lanes,
                } in draft_case()
            ) {
                let team_str = if local_team == 2 { "radiant" } else { "dire" };
                let mut raw = json!({
                    "mode": "player",
                    "matchId": "9001",
                    "gameState": phase_name,
                    "receivedAt": 1000,
                    "players": [{"key": "self", "team": team_str}]
                });
                if let Some(hero) = own_hero {
                    raw["players"][0]["heroId"] = json!(hero);
                }
                let ctx = Context::fresh(&raw, 1001).unwrap();
                let out = finish_poll(raw, Some(&ctx), Ok(snapshot), 1001);
                prop_assert_eq!(&out["draftStatus"], &json!("ready"));

                let published: BTreeSet<(u32, u8, u8)> = out["draft"]["lanes"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|l| {
                        let slot = l["slot"].as_u64().unwrap() as u32;
                        let team = if l["team"] == "radiant" { 2u8 } else { 3u8 };
                        let flags = l["flags"].as_u64().unwrap() as u8;
                        (slot, team, flags)
                    })
                    .collect();

                if phase_num <= 2 {
                    prop_assert!(published.iter().all(|&(_, team, _)| team == local_team));
                    let expected_allied: BTreeSet<(u32, u8, u8)> = expected_lanes
                        .into_iter()
                        .filter(|&(_, team, _)| team == local_team)
                        .collect();
                    prop_assert_eq!(published, expected_allied);
                } else {
                    let expected_all: BTreeSet<(u32, u8, u8)> = expected_lanes.into_iter().collect();
                    prop_assert_eq!(published, expected_all);
                }
            }
        }
    }
}
