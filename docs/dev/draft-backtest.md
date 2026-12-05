# Draft score backtest

Does the pick score (`scorePositions` in `src/shared/draft.ts`) say anything about who wins?
This page measures it offline on finished public matches and compares candidate changes.
Run on 5 December 2026, patch 7.42.

## Method

`scripts/draft-backtest.mjs` has two steps:

```sh
node scripts/draft-backtest.mjs fetch   # about 40 anonymous OpenDota Explorer queries, ~10 min
node --max-old-space-size=8192 scripts/draft-backtest.mjs run [--train-days N] [--tables bracket|all]
```

- **Data.** OpenDota's public match table: ranked All Pick, ten heroes, at least 15 minutes.
  Only hero IDs, the result and the average medal are read; no account IDs, no STRATZ token,
  no personal data. Files stay in `.research/draft-backtest/` (ignored by git).
- **Pair tables.** The training window, 19–30 November 2026 (5,658,461 matches), is
  aggregated per day and per rank bracket on the server into STRATZ-shaped `DraftData`:
  directed against and with pairs whose advantage is the pair's win rate minus the
  expectation from both heroes' win rates (`50 + WRa − WRb` against, `WRa + WRb − 50` with).
  STRATZ is not reachable without the user's token, so these tables stand in for it; their
  definition of advantage is ours, not necessarily STRATZ's.
- **Test set.** Later matches, 1–4 December 2026, sampled 1 in 10 by match ID: 148,742 matches.
  No test match is in the training window. Radiant won 50.6%.
- **Team score.** Each team's score is the sum of its five heroes' scores, with the other four
  as allies and the five opponents as enemies, from the table of the match's bracket (the
  app's automatic choice; all ranks when the medal is unknown). The baseline calls the shipped
  `scorePositions`; variants use a reimplementation that the script first checks against it
  on 2,000 matches (exact to 1e-9). Every hero gets two equal positions, so the single-role
  conflict rule never fires.
- **Metrics.** For Radiant score minus Dire score: AUC of a Radiant win; log-loss and Brier
  score of a logistic fit (intercept and slope, two-fold cross-validated). Differences from
  the shipped formula have 95% intervals: paired bootstrap (200 resamples) for AUC, normal
  approximation of per-match differences for log-loss. A constant prediction has log-loss 0.6931.

## Results

Bracket tables, twelve training days (median games per pair: against 1,078–4,804 per bracket):

| Variant                                     | AUC    | ΔAUC [95% CI]              | Log-loss | Δlog-loss |
| ------------------------------------------- | ------ | -------------------------- | -------- | --------- |
| **Shipped** (1300 / 2500, weight 50, round) | 0.5792 | —                          | 0.68302  | —         |
| a) + 0.1 × (shrunk win rate − 50)           | 0.6029 | +0.0237 [0.0227, 0.0246]   | 0.67618  | −0.0068   |
| a) + 0.25 × (shrunk win rate − 50)          | 0.6173 | +0.0381 [0.0361, 0.0402]   | 0.67105  | −0.0120   |
| a) + 0.5 × (shrunk win rate − 50)           | 0.6166 | +0.0374 [0.0342, 0.0403]   | 0.67132  | −0.0117   |
| a) + 1 × (shrunk win rate − 50)             | 0.6073 | +0.0280 [0.0245, 0.0318]   | 0.67469  | −0.0083   |
| b) two-direction matchups                   | 0.5792 | 0 (identical, see below)   | 0.68302  | 0         |
| c) synergy weight 0                         | 0.5701 | −0.0091 [−0.0099, −0.0081] | 0.68534  | +0.0023   |
| c) synergy weight 25                        | 0.5760 | −0.0032 [−0.0035, −0.0027] | 0.68392  | +0.0009   |
| c) synergy weight 75                        | 0.5804 | +0.0012 [0.0007, 0.0015]   | 0.68263  | −0.0004   |
| c) synergy weight 100                       | 0.5801 | +0.0009 [0.0001, 0.0016]   | 0.68263  | −0.0004   |
| c) weight 50 without per-pair rounding      | 0.5792 | 0.0000                     | 0.68302  | 0.0000    |
| d) against shrinkage 0                      | 0.5761 | −0.0031 [−0.0038, −0.0023] | 0.68394  | +0.0009   |
| d) against shrinkage 650                    | 0.5785 | −0.0007 [−0.0010, −0.0005] | 0.68322  | +0.0002   |
| d) against shrinkage 2600                   | 0.5796 | +0.0004 [0.0001, 0.0007]   | 0.68290  | −0.0001   |
| d) against shrinkage 5200                   | 0.5793 | +0.0001 [−0.0005, 0.0008]  | 0.68293  | −0.0001   |
| d) with shrinkage 0                         | 0.5785 | −0.0007 [−0.0015, 0.0000]  | 0.68310  | +0.0001   |
| d) with shrinkage 1250                      | 0.5796 | +0.0004 [0.0002, 0.0006]   | 0.68285  | −0.0002   |
| d) with shrinkage 5000                      | 0.5782 | −0.0010 [−0.0012, −0.0007] | 0.68334  | +0.0003   |
| d) with shrinkage 10000                     | 0.5767 | −0.0025 [−0.0028, −0.0020] | 0.68377  | +0.0008   |

The log-loss differences of (a) and of every synergy weight have 95% intervals that exclude zero. The full output,
with Brier scores and the 325 / 625 steps, is printed by `run`.

The same grid with **one training day** (428,197 matches, median 82–360 games per pair, so
shrinkage matters) gives shipped AUC 0.5505; win rate +0.25 → +0.049; synergy 75 → +0.0005;
against shrinkage 0 → −0.010, 650 → −0.0009, 2600 → 0.0000, 5200 → −0.0019; with shrinkage
0 → −0.013, 1250 → +0.0006, 5000 → −0.0013. With **all-rank tables** for every match
(twelve days) the shipped AUC is 0.5862, and the variants move the same way.

A free logistic fit of the parts (team difference of counter, synergy at weight 1, and
Σ(shrunk win rate − 50)) gives, on twelve days of bracket tables, coefficients
0.1125 / 0.0875 / 0.0401 per point (cross-validated log-loss 0.67029, the best of all
models). The same fit on the other two runs gives 0.112–0.115 / 0.073–0.089 / 0.040–0.042.

**Calibration.** The shipped score is monotone and well calibrated after the logistic fit:
by tenths of the prediction, observed Radiant wins run 38.0, 43.2, 45.7, 48.0, 49.6, 52.2,
52.7, 55.7, 58.0, 62.4% against predicted 38.1 … 62.9%. The fitted slope is 0.116 log-odds
per point of team-score difference: near even, one point is worth about 2.9 percentage points
of win probability.

**By bracket** (shipped, bracket tables / all-rank tables): Herald–Guardian 0.556 / 0.579,
Crusader–Archon 0.573 / 0.579, Legend–Ancient 0.588 / 0.592, Divine–Immortal 0.575 / 0.591.

## Reading the results

- **The score predicts wins**, modestly: AUC 0.58 with match-up and synergy alone. For
  comparison, Σ hero win rate alone reaches log-loss 0.6809, better than the shipped score's 0.6830.
- **(a) Win rate is the largest missing signal.** Adding it improves every metric by far more
  than any other change, in all three runs. The free fit places it at about 0.36 of the counter
  weight in the team score. In a team-score difference every match-up pair counts twice (once
  in each team's counter) and every ally pair twice (once from each ally), while a hero's win
  rate counts once. For ranking one candidate, the equivalent per-hero term is therefore half:
  `score = counter + synergy + 0.18 × (shrunk position win rate − 50)`, with a sensible range of
  0.12–0.25.
- **(b) Cannot be told apart here.** With our tables the two directed advantages of a pair are
  exact negatives, so averaging both directions changes nothing. With STRATZ's directed values
  it can differ; measuring that needs a dump of STRATZ tables, which this harness does not read.
- **(c) Synergy weight.** 0 and 25 are clearly worse; 75 and 100 are slightly but consistently
  better than 50 (+0.001 AUC). The free fit gives an implied weight of 0.63–0.88 across the runs
  (the ratio carries over to one candidate, since both terms count twice). Per-pair rounding to
  0.01 has no measurable effect.
- **(d) Shrinkage.** Shrinkage itself matters (no shrinkage loses 0.010–0.013 AUC on small
  tables), but the current constants are at or within 0.0006 AUC of the best tested value in
  every run. Against: 1300–2600 are equivalent; with: 1250–2500 are equivalent.
- **Bracket tables cost accuracy here.** All-rank tables beat bracket tables in every bracket,
  most in Herald–Guardian, where the bracket table is smallest. This is about sample size:
  STRATZ's bracket tables may be larger than ours, so it needs checking on STRATZ data first.

## Recommendation

1. **Ship (a)**: add the shrunk position win rate to the score with a weight of about 0.2
   (`0.2 × (shrunk win rate − 50)`, shrunk toward 50% with 290 virtual games as Meta picks
   does), show it as its own part in the tooltip, and update the draft guide, which says win
   rate is not added. This is the only change with a large, unambiguous gain. It touches the
   same function as the hero-bias work, so it belongs in its own pull request after that lands.
2. **Optionally raise the default synergy weight from 50 to 75.** The gain is real but small;
   it is safe either way.
3. **Keep** the shrinkage constants, the per-pair rounding and the one-direction evidence: the
   data gives no reason to change them.
4. **Follow-up:** repeat (b) and the bracket comparison on STRATZ tables, which needs a run of the
   statistics service and an input path for its tables in this script.

## Limits

- Pair tables come from OpenDota's public matches, not STRATZ; magnitudes and the advantage
  definition can differ from what the app shows. Shrinkage constants depend on the spread of
  true advantages, not on sample size, so their comparison should carry over best.
- Win rate here is the hero's overall win rate in the bracket, not per position; the backtest
  has no positions, so the role-conflict penalty and position eligibility are not exercised.
- It scores complete drafts. The app ranks candidates for partial drafts, where only the
  known heroes count; the per-candidate weights above follow from the team score, not from a
  separate test of rankings.
- One patch, twelve plus four days, ranked All Pick only.
