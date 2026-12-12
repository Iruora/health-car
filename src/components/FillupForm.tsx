import { useMemo, useState } from 'preact/hooks';
import { TRIP_TAGS } from '../lib/alerts';
import { checkFillup } from '../lib/calc';
import { db } from '../lib/db';
import type { Car, Fillup } from '../lib/model';
import { formatDay, formatMoney, parseNumber, todayIso } from '../lib/numbers';
import { Icon } from './Icon';

interface Props {
  car: Car;
  fillups: Fillup[];
  editing?: Fillup;
  onDone: () => void;
}

export function FillupForm({ car, fillups, editing, onDone }: Props) {
  const [date, setDate] = useState(editing?.date ?? todayIso());
  const [odometer, setOdometer] = useState(editing ? String(editing.odometer) : '');
  const [litres, setLitres] = useState(editing ? String(editing.litres) : '');
  const [total, setTotal] = useState(editing ? String(editing.totalPrice) : '');
  const [full, setFull] = useState(editing?.full ?? true);
  const [missed, setMissed] = useState(editing?.missedPrevious ?? false);
  const [station, setStation] = useState(editing?.station ?? '');
  const [note, setNote] = useState(editing?.note ?? '');
  const [tags, setTags] = useState<string[]>(editing?.tags ?? []);
  const toggleTag = (t: string) => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]);
  const [submitted, setSubmitted] = useState(false);
  const [acceptWarnings, setAcceptWarnings] = useState(false);

  const lastOdo = useMemo(
    () => Math.max(0, ...fillups.filter((f) => f.id !== editing?.id).map((f) => f.odometer)),
    [fillups, editing],
  );

  const candidate = {
    id: editing?.id,
    carId: car.id!,
    date,
    odometer: parseNumber(odometer) ?? NaN,
    litres: parseNumber(litres) ?? NaN,
    totalPrice: parseNumber(total) ?? NaN,
    full,
    missedPrevious: missed,
    station: station.trim() || undefined,
    note: note.trim() || undefined,
    tags: tags.length ? tags : undefined,
    dismissedAlerts: editing?.dismissedAlerts,
  };
  const issues = checkFillup(candidate, fillups, car.tankLitres);
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const ppl = candidate.litres > 0 && candidate.totalPrice >= 0 ? candidate.totalPrice / candidate.litres : null;

  async function save(e: Event) {
    e.preventDefault();
    setSubmitted(true);
    if (errors.length) return;
    if (warnings.length && !acceptWarnings) {
      setAcceptWarnings(true);
      return;
    }
    const record: Fillup = { ...candidate };
    if (record.id == null) delete record.id;
    if (!record.station) delete record.station;
    if (!record.note) delete record.note;
    if (!record.tags) delete record.tags;
    if (!record.dismissedAlerts) delete record.dismissedAlerts;
    await db.fillups.put(record);
    onDone();
  }

  async function remove() {
    if (editing?.id != null && confirm(`Delete the fill-up of ${editing.date} at ${editing.odometer} km?`)) {
      await db.fillups.delete(editing.id);
      onDone();
    }
  }

  const sinceLast = Number.isFinite(candidate.odometer) && lastOdo ? candidate.odometer - lastOdo : null;

  return (
    <form class="form form-wrap" onSubmit={save} noValidate>
      {editing && (
        <div class="form-title">
          <h2>Edit the fill-up of {formatDay(editing.date)}</h2>
          <button type="button" class="btn danger" onClick={remove}>
            <Icon name="trash" size={20} />
            Delete
          </button>
        </div>
      )}
      <div class="fields">
        <label class="field">
          Date
          <input type="date" value={date} onInput={(e) => setDate(e.currentTarget.value)} required />
        </label>
        <label class="field">
          Odometer (km)
          <input
            inputMode="numeric"
            value={odometer}
            placeholder={lastOdo ? `last: ${lastOdo}` : 'e.g. 152340'}
            onInput={(e) => setOdometer(e.currentTarget.value)}
            required
          />
        </label>
        <label class="field">
          Litres
          <input
            inputMode="decimal"
            value={litres}
            placeholder="e.g. 38,52"
            onInput={(e) => setLitres(e.currentTarget.value)}
            required
          />
        </label>
        <label class="field">
          Total paid ({car.currency})
          <input
            inputMode="decimal"
            value={total}
            placeholder="e.g. 66,40"
            onInput={(e) => setTotal(e.currentTarget.value)}
            required
          />
        </label>
      </div>
      <div class="form-meta">
        <span>
          {lastOdo ? `Last reading ${lastOdo.toLocaleString()} km` : 'First fill-up'}
          {sinceLast != null && sinceLast > 0 ? ` · +${sinceLast.toLocaleString()} km` : ''}
        </span>
        {ppl != null && Number.isFinite(ppl) && <strong>{formatMoney(ppl, car.currency, 3)}/L</strong>}
      </div>

      <div class="switches">
        <label class="switch-row">
          <span>Filled to the brim (the pump clicked off)</span>
          <input
            type="checkbox"
            role="switch"
            class="switch"
            checked={full}
            onChange={(e) => setFull(e.currentTarget.checked)}
          />
        </label>
        <label class="switch-row">
          <span>I forgot to log a fill-up before this one</span>
          <input
            type="checkbox"
            role="switch"
            class="switch"
            checked={missed}
            onChange={(e) => setMissed(e.currentTarget.checked)}
          />
        </label>
      </div>

      <fieldset class="tags">
        <legend>
          How was this tank driven? <span class="optional">Since the last fill-up, optional</span>
        </legend>
        <div class="chips">
          {TRIP_TAGS.map((t) => (
            <button type="button" key={t} class="chip" aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)}>
              {tags.includes(t) && <Icon name="check" size={16} />}
              {t}
            </button>
          ))}
        </div>
      </fieldset>

      <div class="fields">
        <label class="field">
          <span>
            Station <span class="optional">optional</span>
          </span>
          <input value={station} onInput={(e) => setStation(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span>
            Note <span class="optional">optional</span>
          </span>
          <input
            value={note}
            placeholder="motorway trip, winter tyres…"
            onInput={(e) => setNote(e.currentTarget.value)}
          />
        </label>
      </div>
      {submitted && errors.length > 0 && (
        <ul class="issues error" role="alert">
          {errors.map((i) => (
            <li key={i.message}>{i.message}</li>
          ))}
        </ul>
      )}
      {acceptWarnings && warnings.length > 0 && errors.length === 0 && (
        <ul class="issues warning" role="alert">
          {warnings.map((i) => (
            <li key={i.message}>{i.message}</li>
          ))}
          <li>Press Save again to keep it anyway.</li>
        </ul>
      )}
      <div class="form-actions">
        <button type="button" class="btn outline" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" class="btn primary">
          Save fill-up
        </button>
      </div>
    </form>
  );
}
