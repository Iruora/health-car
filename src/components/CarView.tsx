import { useState } from 'preact/hooks';
import { db } from '../lib/db';
import type { Car, FuelType } from '../lib/model';
import { parseNumber } from '../lib/numbers';

export function CarView({ car }: { car: Car }) {
  const [form, setForm] = useState({
    name: car.name,
    make: car.make,
    model: car.model,
    year: car.year ? String(car.year) : '',
    fuelType: car.fuelType,
    tankLitres: car.tankLitres ? String(car.tankLitres) : '',
    currency: car.currency,
    threshold: String(car.alertThresholdPct ?? 15),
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
    await db.cars.update(car.id!, {
      name: form.name.trim() || 'My car',
      make: form.make.trim(),
      model: form.model.trim(),
      year: year ?? undefined,
      fuelType: form.fuelType,
      tankLitres: tank ?? undefined,
      currency: form.currency.trim().toUpperCase() || 'EUR',
      alertThresholdPct: threshold && threshold >= 3 && threshold <= 100 ? threshold : 15,
    });
    setSaved(true);
  }

  return (
    <form class="card form" onSubmit={save}>
      <h2>Car</h2>
      <div class="grid2">
        <label>
          Name
          <input value={form.name} onInput={set('name')} />
        </label>
        <label>
          Fuel
          <select value={form.fuelType} onChange={(e) => setForm({ ...form, fuelType: e.currentTarget.value as FuelType })}>
            <option value="petrol">Petrol</option>
            <option value="diesel">Diesel</option>
            <option value="lpg">LPG</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>
          Make
          <input value={form.make} onInput={set('make')} />
        </label>
        <label>
          Model
          <input value={form.model} onInput={set('model')} />
        </label>
        <label>
          Year
          <input inputMode="numeric" value={form.year} onInput={set('year')} />
        </label>
        <label>
          Tank (litres)
          <input inputMode="decimal" value={form.tankLitres} onInput={set('tankLitres')} />
        </label>
        <label>
          Currency
          <input value={form.currency} maxLength={3} onInput={set('currency')} />
        </label>
        <label>
          Alert when a tank is this % above usual
          <input inputMode="numeric" value={form.threshold} onInput={set('threshold')} />
        </label>
      </div>
      <p class="hint">
        Usual consumption is the median of your previous 6 tanks. A slow drift is flagged at two thirds of this
        figure, when 3 tanks in a row sit above the usual level.
      </p>
      <p class="hint">The tank size is only used to flag a fill-up that looks too big. Check it in the owner's manual.</p>
      <div class="actions">
        {saved && <span class="saved">Saved</span>}
        <button type="submit" class="primary">
          Save
        </button>
      </div>
    </form>
  );
}
