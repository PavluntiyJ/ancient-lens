import { useEffect, useRef, useState } from 'react';
import { draftLanes, laneForPosition, type Position } from '../../shared/draft';
import { matchesShortcut } from '../../shared/shortcuts';
import { laneKeys, shortcutBlocked } from '../DraftPanels';
import { useShortcuts } from '../shortcut-context';

export type LanePanel = 'left' | 'right' | 'third';
type Lanes = Record<LanePanel, number>;
const panels: LanePanel[] = ['left', 'right', 'third'];

// The left panel keeps the key of the single lane every panel shared before, so an existing
// choice carries over; the other panels start from it until they have their own.
const storageKey = (panel: LanePanel) => (panel === 'left' ? 'preferred-lane' : `preferred-lane-${panel}`);
const valid = (value: number) => Number.isInteger(value) && value >= 0 && value < draftLanes.length;
const savedLanes = (): Lanes => {
  const read = (panel: LanePanel) => {
    const raw = localStorage.getItem(storageKey(panel));
    return raw === null ? null : Number(raw);
  };
  const left = read('left');
  const base = left !== null && valid(left) ? left : 0;
  const lanes = { left: base, right: base, third: base };
  for (const panel of ['right', 'third'] as const) {
    const value = read(panel);
    if (value !== null && valid(value)) lanes[panel] = value;
  }
  return lanes;
};

/**
 * The lane each analysis panel's suggestion pages show (an index into `draftLanes`). Each
 * starts from its last chosen lane and follows the own assigned position once per match; the
 * left and right panels' stored lane keys cycle their own lane while the screen is active.
 * Once the user picks a panel's lane in a match, the position no longer moves that panel.
 */
export function useLaneChoice(match: string, active: boolean, ownPosition: Position | undefined) {
  const [lanes, setLanes] = useState(savedLanes);
  // Per panel, the match whose lane was already chosen (automatically or by the user).
  const laneDecided = useRef<Record<LanePanel, string>>({ left: '', right: '', third: '' });
  const currentMatch = useRef('');
  currentMatch.current = match;
  const choose = (panel: LanePanel, pick: (index: number) => number) => {
    laneDecided.current[panel] = currentMatch.current;
    setLanes((current) => {
      const next = pick(current[panel]);
      localStorage.setItem(storageKey(panel), String(next));
      return { ...current, [panel]: next };
    });
  };
  const setLane = (panel: LanePanel, index: number) => choose(panel, () => index);
  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  const shortcuts = useShortcuts();
  const [leftPrevious, leftNext] = laneKeys(shortcuts, 'left')!;
  const [rightPrevious, rightNext] = laneKeys(shortcuts, 'right')!;
  useEffect(() => {
    if (!active) return;
    const bindings: [LanePanel, string, string][] = [
      ['left', leftPrevious, leftNext],
      ['right', rightPrevious, rightNext],
    ];
    const keydown = (event: KeyboardEvent) => {
      if (shortcutBlocked(event)) return;
      for (const [panel, previous, next] of bindings) {
        const direction = matchesShortcut(event, next) ? 1 : matchesShortcut(event, previous) ? -1 : 0;
        if (!direction) continue;
        event.preventDefault();
        chooseRef.current(panel, (index) => (index + direction + draftLanes.length) % draftLanes.length);
        return;
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [active, leftPrevious, leftNext, rightPrevious, rightNext]);
  // Each panel's lane follows the own assigned role once per match.
  useEffect(() => {
    if (!match || ownPosition === undefined) return;
    const follow = panels.filter((panel) => laneDecided.current[panel] !== match);
    if (!follow.length) return;
    for (const panel of follow) laneDecided.current[panel] = match;
    setLanes((current) => {
      const next = { ...current };
      for (const panel of follow) next[panel] = laneForPosition(ownPosition);
      return next;
    });
  }, [match, ownPosition]);
  return { lanes, setLane };
}
