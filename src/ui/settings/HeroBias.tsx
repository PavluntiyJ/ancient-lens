import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Hero } from '../../shared/domain';
import { addBiasHero, biasStrengthNames, biasStrengths, removeBiasHero, type HeroBias } from '../../shared/hero-bias';
import { api } from '../App';
import { setHeroBias, useHeroBias } from '../preferences';

type List = 'prefer' | 'avoid';
const listNames: Record<List, string> = { prefer: 'Prefer', avoid: 'Avoid' };

function BiasList({ list, bias, heroes, disabled }: { list: List; bias: HeroBias; heroes: Hero[]; disabled: boolean }) {
  const name = (id: number) => heroes.find((hero) => hero.id === id)?.localized_name ?? `Hero #${id}`;
  const addable = heroes
    .filter((hero) => !bias[list].includes(hero.id))
    .sort((a, b) => a.localized_name.localeCompare(b.localized_name));
  return (
    <div className="bias-list" role="group" aria-label={`${listNames[list]} heroes`}>
      <b>{listNames[list]}</b>
      <div className="bias-chips">
        {bias[list].map((id) => (
          <button
            key={id}
            type="button"
            className="hero-chip"
            disabled={disabled}
            aria-label={`Remove ${name(id)} from ${listNames[list]}`}
            onClick={() => setHeroBias((current) => removeBiasHero(current, list, id))}
          >
            {name(id)}
            <X size={13} />
          </button>
        ))}
        {!bias[list].length && <span className="muted">No heroes</span>}
      </div>
      <select
        aria-label={`Add hero to ${listNames[list]}`}
        value=""
        disabled={disabled || !addable.length}
        onChange={(event) => {
          const id = Number(event.target.value);
          if (id) setHeroBias((current) => addBiasHero(current, list, id));
        }}
      >
        <option value="">{heroes.length ? 'Add a hero…' : 'Hero list unavailable'}</option>
        {addable.map((hero) => (
          <option key={hero.id} value={hero.id}>
            {hero.localized_name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Prefer and Avoid hero lists and one strength: a nudge to the order of your own pick suggestions. */
export function HeroBiasSettings({ suggestions }: { suggestions?: boolean }) {
  const bias = useHeroBias();
  const [heroes, setHeroes] = useState<Hero[]>([]);
  useEffect(() => {
    let active = true;
    // Names only: without the hero list the chips show ids and nothing new can be added.
    void Promise.resolve(api.getHeroes()).then(
      (value) => active && setHeroes(Array.isArray(value) ? value : []),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  const disabled = suggestions === false;
  return (
    <div className={`hero-bias synergy-setting${disabled ? ' disabled' : ''}`} id="settings-hero-bias">
      <span id="hero-bias-label">Hero bias</span>
      <div className="scale-options" role="group" aria-labelledby="hero-bias-label" aria-describedby="hero-bias-note">
        {biasStrengths.map((value) => (
          <button
            key={value}
            type="button"
            disabled={disabled}
            aria-pressed={bias.strength === value}
            onClick={() => setHeroBias((current) => ({ ...current, strength: value }))}
          >
            {biasStrengthNames[value]}
          </button>
        ))}
      </div>
      <p className="fine-print" id="hero-bias-note">
        {disabled
          ? 'Unavailable: pick suggestions need STRATZ (Settings → Connections → STRATZ).'
          : 'Moves preferred heroes up and avoided heroes down in the pick suggestions for your own team (for both teams when your side is unknown). Strong is about the gap between the best and the 24th suggestion. It only changes the order: positions, bans and the win rate filter still apply.'}
      </p>
      <div className="bias-lists">
        <BiasList list="prefer" bias={bias} heroes={heroes} disabled={disabled} />
        <BiasList list="avoid" bias={bias} heroes={heroes} disabled={disabled} />
      </div>
    </div>
  );
}
