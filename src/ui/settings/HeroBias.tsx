import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, X } from 'lucide-react';
import type { Hero } from '../../shared/domain';
import {
  BIAS_DEFAULT,
  biasStrengthNames,
  biasStrengths,
  removeBiasHero,
  setBiasHero,
  sortedBiasHeroes,
  type BiasHero,
} from '../../shared/hero-bias';
import { api } from '../App';
import { Portrait } from '../Portrait';
import { setHeroBias, useHeroBias } from '../preferences';

/** Portraits per row of the picker; the arrow keys move by this many for Up and Down. */
const COLUMNS = 6;
const attributes = [
  { id: 'str', name: 'Strength' },
  { id: 'agi', name: 'Agility' },
  { id: 'int', name: 'Intelligence' },
  { id: 'all', name: 'Universal' },
] as const;
const byName = (a: Hero, b: Hero) => a.localized_name.localeCompare(b.localized_name);

/** What the picker shows: the four attribute groups, each alphabetical, or with a text the
 * heroes whose name contains it as one group, names starting with it first. */
export function pickerGroups(heroes: Hero[], text: string): { id: string; name: string; heroes: Hero[] }[] {
  const query = text.trim().toLowerCase();
  if (query) {
    const starts = (hero: Hero) => Number(hero.localized_name.toLowerCase().startsWith(query));
    const found = heroes
      .filter((hero) => hero.localized_name.toLowerCase().includes(query))
      .sort((a, b) => starts(b) - starts(a) || byName(a, b));
    return found.length ? [{ id: 'found', name: 'Matching heroes', heroes: found }] : [];
  }
  const known = new Set<string>(['str', 'agi', 'int']);
  return attributes.map(({ id, name }) => ({
    id,
    name,
    heroes: heroes
      .filter((hero) => (known.has(hero.primary_attr) ? hero.primary_attr === id : id === 'all'))
      .sort(byName),
  }));
}

/**
 * A search field that opens a grid of hero portraits, grouped by attribute. Typing filters
 * it; choosing a hero adds it as Prefer and Medium, empties the field and keeps the grid
 * open, so several heroes can be added in a row. Heroes already listed are dimmed.
 */
function HeroSearch({ heroes, taken, disabled }: { heroes: Hero[]; taken: ReadonlySet<number>; disabled: boolean }) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const groups = useMemo(() => pickerGroups(heroes, text), [heroes, text]);
  // The arrow keys and Enter work on the heroes that can still be added.
  const choices = useMemo(
    () => groups.flatMap((group) => group.heroes).filter((hero) => !taken.has(hero.id)),
    [groups, taken],
  );
  const shown = open && !disabled && heroes.length > 0;
  const current = choices[Math.min(active, choices.length - 1)];
  const optionId = (hero: Hero) => `${id}-${hero.id}`;
  useEffect(() => {
    if (shown && current) document.getElementById(optionId(current))?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the option id follows the hero
  }, [shown, current?.id]);
  const add = (hero: Hero) => {
    if (taken.has(hero.id)) return;
    setHeroBias((bias) => setBiasHero(bias, hero.id, BIAS_DEFAULT.side, BIAS_DEFAULT.strength));
    setText('');
    setActive(0);
  };
  const move = (delta: number) =>
    setActive(Math.max(0, Math.min(choices.length - 1, Math.min(active, choices.length - 1) + delta)));
  const keydown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS };
    if (event.key in steps) {
      event.preventDefault();
      if (!shown) setOpen(true);
      else move(steps[event.key]!);
    } else if (event.key === 'Enter' && shown && current) {
      event.preventDefault();
      add(current);
    } else if (event.key === 'Escape' && shown) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };
  return (
    <div
      className="hero-search"
      ref={root}
      onBlur={(event) => {
        if (!root.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <input
        type="text"
        role="combobox"
        aria-label="Add a hero"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-activedescendant={shown && current ? optionId(current) : undefined}
        placeholder={heroes.length ? 'Add a hero…' : 'Hero list unavailable'}
        autoComplete="off"
        spellCheck={false}
        value={text}
        disabled={disabled || !heroes.length}
        onChange={(event) => {
          setText(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={keydown}
      />
      {shown && (
        <div
          className="hero-search-popover"
          // Keeps the focus in the field, so several heroes can be added in a row.
          onMouseDown={(event) => event.preventDefault()}
        >
          <div role="listbox" id={`${id}-list`} aria-label="Heroes">
            {groups.map((group) => (
              <div key={group.id} role="group" aria-labelledby={`${id}-${group.id}`}>
                <h4 id={`${id}-${group.id}`}>{group.name}</h4>
                <div className="hero-grid">
                  {group.heroes.map((hero) => {
                    const added = taken.has(hero.id);
                    return (
                      <div
                        key={hero.id}
                        id={optionId(hero)}
                        role="option"
                        aria-selected={hero.id === current?.id}
                        aria-disabled={added || undefined}
                        aria-label={added ? `${hero.localized_name} (already listed)` : hero.localized_name}
                        title={hero.localized_name}
                        className={`hero-cell${added ? ' added' : ''}${hero.id === current?.id ? ' active' : ''}`}
                        onMouseEnter={() => {
                          const index = choices.indexOf(hero);
                          if (index >= 0) setActive(index);
                        }}
                        onClick={() => add(hero)}
                      >
                        <Portrait hero={hero} />
                        {added && <Check size={14} aria-hidden="true" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {!groups.length && <p className="muted">No hero matches</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function BiasRow({ entry, hero, disabled }: { entry: BiasHero; hero?: Hero; disabled: boolean }) {
  const name = hero?.localized_name ?? `Hero #${entry.id}`;
  const change = (side: BiasHero['side'], strength: BiasHero['strength']) =>
    setHeroBias((bias) => setBiasHero(bias, entry.id, side, strength));
  return (
    <li className="bias-row" role="group" aria-label={name}>
      <span className="bias-hero">
        <Portrait hero={hero} />
        {name}
      </span>
      <span className="bias-segments" role="group" aria-label={`${name}: side`}>
        {(['prefer', 'avoid'] as const).map((side) => (
          <button
            key={side}
            type="button"
            disabled={disabled}
            aria-pressed={entry.side === side}
            onClick={() => change(side, entry.strength)}
          >
            {side === 'prefer' ? 'Prefer' : 'Avoid'}
          </button>
        ))}
      </span>
      <span className="bias-segments" role="group" aria-label={`${name}: strength`}>
        {biasStrengths.map((strength) => (
          <button
            key={strength}
            type="button"
            disabled={disabled}
            aria-pressed={entry.strength === strength}
            onClick={() => change(entry.side, strength)}
          >
            {biasStrengthNames[strength]}
          </button>
        ))}
      </span>
      <button
        type="button"
        className="icon-button"
        disabled={disabled}
        aria-label={`Remove ${name}`}
        onClick={() => setHeroBias((bias) => removeBiasHero(bias, entry.id))}
      >
        <X size={14} />
      </button>
    </li>
  );
}

/** Heroes you prefer or avoid, each with its own strength: a nudge to the order of your own pick suggestions. */
export function HeroBiasSettings({ suggestions }: { suggestions?: boolean }) {
  const bias = useHeroBias();
  const [heroes, setHeroes] = useState<Hero[]>([]);
  useEffect(() => {
    let active = true;
    // Names only: without the hero list the rows show ids and nothing new can be added.
    void Promise.resolve(api.getHeroes()).then(
      (value) => active && setHeroes(Array.isArray(value) ? value : []),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  const disabled = suggestions === false;
  const taken = useMemo(() => new Set(bias.heroes.map((hero) => hero.id)), [bias]);
  const heroOf = (id: number) => heroes.find((hero) => hero.id === id);
  const rows = sortedBiasHeroes(bias, (id) => heroOf(id)?.localized_name ?? `Hero #${id}`);
  return (
    <div className={`hero-bias synergy-setting${disabled ? ' disabled' : ''}`} id="settings-hero-bias">
      <label className={disabled ? 'disabled' : undefined}>
        <input
          type="checkbox"
          checked={bias.enabled}
          disabled={disabled}
          aria-describedby="hero-bias-note"
          onChange={(event) => setHeroBias((current) => ({ ...current, enabled: event.target.checked }))}
        />{' '}
        Hero bias
      </label>
      <p className="fine-print" id="hero-bias-note">
        {disabled
          ? 'Unavailable: pick suggestions need STRATZ (Settings → Connections → STRATZ).'
          : 'Moves each listed hero up (Prefer) or down (Avoid) in the pick suggestions for your own team, or for both teams when your side is unknown. Each hero has its own strength; Strong is about the gap between the best and the 24th suggestion. It only changes the order: positions, bans and the win rate filter still apply. Off by default.'}
      </p>
      <HeroSearch heroes={heroes} taken={taken} disabled={disabled} />
      <ul className="bias-rows" aria-label="Heroes with a bias">
        {rows.map((entry) => (
          <BiasRow key={entry.id} entry={entry} hero={heroOf(entry.id)} disabled={disabled} />
        ))}
        {!rows.length && <li className="muted">No heroes yet</li>}
      </ul>
    </div>
  );
}
