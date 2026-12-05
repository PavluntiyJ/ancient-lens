import { SlidersHorizontal } from 'lucide-react';
import { defaultDisplay, displayScales, setDisplaySettings, useDisplaySettings } from '../preferences';

export function AppearanceSettings() {
  const display = useDisplaySettings();
  return (
    <section className="panel display-settings" id="settings-appearance">
      <h2 className="panel-title">
        <SlidersHorizontal size={16} aria-hidden="true" />
        Appearance
      </h2>
      <div className="setting-row">
        <span className="setting-copy">
          <span className="setting-name" id="scale-label">
            Interface scale
          </span>
          <span className="fine-print">
            Scales the whole window. The match screen still shrinks itself to fit, down to 90%.
          </span>
        </span>
        <div className="segmented scale-options" role="group" aria-labelledby="scale-label">
          {displayScales.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={display.scale === value}
              onClick={() => setDisplaySettings({ scale: value })}
            >
              {value}%
            </button>
          ))}
        </div>
      </div>
      <label className="setting-row">
        <span className="setting-copy">
          <span className="setting-name">Compact rows</span>
          <span className="fine-print">Shorter roster rows, so more fits on a small screen.</span>
        </span>
        <input
          type="checkbox"
          checked={display.compact}
          onChange={(e) => setDisplaySettings({ compact: e.target.checked })}
        />
      </label>
      <div className="setting-row-stack">
        <fieldset>
          <legend>Match table columns</legend>
          {(
            [
              ['rank', 'Rank'],
              ['totals', 'Total matches'],
              ['frequent', 'Frequent heroes'],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={display[key]}
                onChange={(e) => setDisplaySettings({ [key]: e.target.checked })}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <p className="fine-print">Hidden columns only leave the roster table; their data still loads.</p>
      </div>
      <div className="setting-actions">
        <button className="secondary" onClick={() => setDisplaySettings(defaultDisplay)}>
          Reset appearance
        </button>
      </div>
    </section>
  );
}
