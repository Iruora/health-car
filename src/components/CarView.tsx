import { useState } from 'preact/hooks';
import { db } from '../lib/db';
import type { Car, Fillup, FuelType } from '../lib/model';
import { BackupView } from './BackupView';
import { parseNumber } from '../lib/numbers';
import { setThemePref, useTheme, type ThemePref } from '../lib/theme';
import { BODIES, BODY_ORDER, PAINTS, pictureOf } from '../lib/carPicture';
import { CarThumb } from './CarScene';
import { Icon } from './Icon';

const THEMES: [ThemePref, string][] = [
  ['system', 'Automatic'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

export function CarView({ car, fillups }: { car: Car; fillups: Fillup[] }) {
  const { pref } = useTheme();
  const [form, setForm] = useState({
    name: car.name,
    make: car.make,
    model: car.model,
    year: car.year ? String(car.year) : '',
    fuelType: car.fuelType,
    tankLitres: car.tankLitres ? String(car.tankLitres) : '',
    currency: car.currency,
    threshold: String(car.alertThresholdPct ?? 15),
    engineLitres: car.engineLitres ? String(car.engineLitres) : '',
  });
  const [saved, setSaved] = useState(false);
  const set = (k: keyof typeof form) => (e: Event) => {
    setSaved(false);
    setForm({ ...form, [k]: (e.currentTarget as HTMLInputElement).value });
  };

  async function save(e: Event) {
    e.preventDefault();
    const year = parseNumber(form.year);
    const tank = parseNumber(form.tankLitres);
    const threshold = parseNumber(form.threshold);
    const engine = parseNumber(form.engineLitres);
    await db.cars.update(car.id!, {
      name: form.name.trim() || 'My car',
      make: form.make.trim(),
      model: form.model.trim(),
      year: year ?? undefined,
      fuelType: form.fuelType,
      tankLitres: tank ?? undefined,
      currency: form.currency.trim().toUpperCase() || 'EUR',
      alertThresholdPct: threshold && threshold >= 3 && threshold <= 100 ? threshold : 15,
      engineLitres: engine && engine >= 0.6 && engine <= 8 ? engine : undefined,
    });
    setSaved(true);
  }

  return (
    <section>
      <form class="card form form-wrap" onSubmit={save}>
        <h2>Your car</h2>
        <div class="fields">
          <label class="field">
            Name
            <input value={form.name} onInput={set('name')} />
          </label>
          <label class="field">
            Fuel
            <select
              value={form.fuelType}
              onChange={(e) => setForm({ ...form, fuelType: e.currentTarget.value as FuelType })}
            >
              <option value="petrol">Petrol</option>
              <option value="diesel">Diesel</option>
              <option value="lpg">LPG</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label class="field">
            Make
            <input value={form.make} onInput={set('make')} />
          </label>
          <label class="field">
            Model
            <input value={form.model} onInput={set('model')} />
          </label>
          <label class="field">
            Year
            <input inputMode="numeric" value={form.year} onInput={set('year')} />
          </label>
          <label class="field">
            Tank (litres)
            <input inputMode="decimal" value={form.tankLitres} onInput={set('tankLitres')} />
          </label>
          <label class="field">
            Engine size (litres)
            <input inputMode="decimal" value={form.engineLitres} placeholder="1.25" onInput={set('engineLitres')} />
          </label>
          <label class="field">
            Currency
            <input value={form.currency} maxLength={3} onInput={set('currency')} />
          </label>
          <label class="field">
            Alert when a tank is this % above usual
            <input inputMode="numeric" value={form.threshold} onInput={set('threshold')} />
          </label>
        </div>
        <p class="hint">
          Usual consumption is the median of your previous 6 tanks. A slow drift is flagged at two thirds of this
          figure, when 3 tanks in a row sit above the usual level.
        </p>
        <p class="hint">
          The tank size is only used to flag a fill-up that looks too big. Check it in the owner's manual.
        </p>
        <p class="hint">
          The engine size tunes the live fuel estimate when the car has no air-flow sensor. It's on the registration
          document (1.25 or 1.4 for most 2009 Fiesta petrols).
        </p>
        <div class="actions end">
          {saved && (
            <span class="saved" role="status">
              <Icon name="check" size={18} />
              Saved
            </span>
          )}
          <button type="submit" class="btn primary">
            Save
          </button>
        </div>
      </form>

      <CarPictureCard car={car} />

      <div class="card form-wrap">
        <h2>Appearance</h2>
        <div class="segmented" role="group" aria-label="Theme">
          {THEMES.map(([id, label]) => (
            <button key={id} aria-pressed={pref === id} onClick={() => setThemePref(id)}>
              {label}
            </button>
          ))}
        </div>
        <p class="hint">Automatic follows the phone or head unit. Dark is easier on the eyes when driving at night.</p>
      </div>

      <div id="backup" class="backup-wrap">
        <BackupView car={car} fillups={fillups} />
      </div>
    </section>
  );
}

/** How this car is drawn on the head unit's Live tab. Each car keeps its own. */
function CarPictureCard({ car }: { car: Car }) {
  const pic = pictureOf(car);
  // Read the stored picture inside the transaction, so two quick taps don't undo each other.
  const save = (patch: Partial<typeof pic>) =>
    db.transaction('rw', db.cars, async () => {
      const fresh = await db.cars.get(car.id!);
      await db.cars.update(car.id!, { picture: { ...pictureOf(fresh ?? car), ...patch } });
    });
  const paintName = PAINTS.find((p) => p.hex === pic.paint)?.name ?? 'Custom';
  return (
    <div class="card form-wrap car-picture">
      <h2>Car picture</h2>
      <p class="hint">Shown moving on the Live tab's Car view in the car. Pick the shape closest to yours.</p>
      <div class="picture-shapes" role="group" aria-label="Body shape">
        {BODY_ORDER.map((b) => (
          <button key={b} type="button" class="picture-shape" aria-pressed={pic.body === b} onClick={() => save({ body: b })}>
            <CarThumb picture={{ body: b, paint: pic.paint }} />
            <strong>{BODIES[b].label}</strong>
            <small>{BODIES[b].examples}</small>
          </button>
        ))}
      </div>
      <h3 class="picture-sub">Paint colour · {paintName}</h3>
      <div class="picture-paints" role="group" aria-label="Paint colour">
        {PAINTS.map((p) => (
          <button
            key={p.hex}
            type="button"
            class="paint-swatch"
            style={{ background: p.hex }}
            aria-label={p.name}
            aria-pressed={pic.paint === p.hex}
            onClick={() => save({ paint: p.hex })}
          />
        ))}
      </div>
    </div>
  );
}
