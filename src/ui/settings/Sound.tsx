import { Volume2 } from 'lucide-react';
import { setEncounterSound, setEncounterVolume, useEncounterSound, useEncounterVolume } from '../preferences';
import { playChime } from '../sound';

export function SoundSettings() {
  const encounterSound = useEncounterSound();
  const volume = useEncounterVolume();
  return (
    <section className="panel display-settings" id="settings-sound">
      <h2 className="panel-title">
        <Volume2 size={16} aria-hidden="true" />
        Sound
      </h2>
      <label className="setting-row">
        <span className="setting-copy">
          <span className="setting-name">Chime for players with a note</span>
          <span className="fine-print">
            Plays two soft notes when a match has someone you wrote a note about, once per player.
          </span>
        </span>
        <input type="checkbox" checked={encounterSound} onChange={(e) => setEncounterSound(e.target.checked)} />
      </label>
      <div className={`setting-row${encounterSound ? '' : ' disabled'}`}>
        <label className="setting-copy" htmlFor="encounter-volume">
          <span className="setting-name">Chime volume: {volume}%</span>
          <span className="fine-print">Notes are kept on this computer by Dota ID, so private profiles count too.</span>
        </label>
        <input
          id="encounter-volume"
          type="range"
          min="0"
          max="100"
          step="5"
          aria-label="Chime volume"
          value={volume}
          disabled={!encounterSound}
          onChange={(event) => setEncounterVolume(Number(event.target.value))}
          // The new level is heard when the slider is let go, not at every step of a drag.
          onPointerUp={() => playChime('note')}
          onKeyUp={() => playChime('note')}
        />
      </div>
      <div className="setting-actions">
        <button type="button" className="secondary" onClick={() => playChime('note')}>
          Play note
        </button>
      </div>
    </section>
  );
}
