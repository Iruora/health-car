import { useState } from 'preact/hooks';
import { db } from '../lib/db';
import type { Car, ServiceRecord } from '../lib/model';
import { formatDay, parseNumber, todayIso } from '../lib/numbers';
import { dueLine, serviceStatus, statusLine, type ServiceStatus, type StatusContext } from '../lib/service';

interface Props {
  car: Car;
  status: ServiceStatus;
  statuses: ServiceStatus[];
  ctx: StatusContext;
  onDone: () => void;
}

export function ServiceDoneForm({ car, status, statuses, ctx, onDone }: Props) {
  const [date, setDate] = useState(todayIso());
  const [odometer, setOdometer] = useState(ctx.odometer != null ? String(ctx.odometer) : '');
  const [cost, setCost] = useState('');
  const [garage, setGarage] = useState('');
  const [note, setNote] = useState('');
  const [also, setAlso] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const toggle = (id: number) => setAlso(also.includes(id) ? also.filter((x) => x !== id) : [...also, id]);

  const others = statuses.filter((s) => s.item.id !== status.item.id);
  const km = parseNumber(odometer);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= todayIso();
  const record: Omit<ServiceRecord, 'itemId'> = {
    carId: car.id!,
    date,
    odometer: km != null && km >= 0 ? Math.round(km) : undefined,
  };
  const preview = validDate
    ? serviceStatus(status.item, [{ ...record, itemId: status.item.id!, id: -1 }], {
        ...ctx,
        odometer: Math.max(ctx.odometer ?? 0, record.odometer ?? 0) || null,
      })
    : null;

  async function save(e: Event) {
    e.preventDefault();
    if (!validDate) {
      setError('Enter a date that is not in the future.');
      return;
    }
    if (odometer.trim() && (km == null || km < 0)) {
      setError('The odometer must be a number of km, or left empty.');
      return;
    }
    const c = parseNumber(cost);
    const extra = {
      ...(c != null && c >= 0 ? { cost: c } : {}),
      ...(garage.trim() ? { garage: garage.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    const rows: ServiceRecord[] = [
      { ...record, itemId: status.item.id!, ...extra },
      ...also.map((id) => ({ ...record, itemId: id, ...(garage.trim() ? { garage: garage.trim() } : {}) })),
    ];
    await db.serviceRecords.bulkAdd(rows);
    onDone();
  }

  return (
    <form class="form form-wrap" onSubmit={save}>
      <div class="card form">
        <div class="fields">
          <label class="field">
            Date
            <input type="date" value={date} max={todayIso()} onInput={(e) => setDate(e.currentTarget.value)} />
          </label>
          <label class="field">
            Odometer (km)
            <input inputMode="numeric" value={odometer} onInput={(e) => setOdometer(e.currentTarget.value)} />
          </label>
          <label class="field">
            <span>
              Cost ({car.currency}) <span class="optional">optional</span>
            </span>
            <input inputMode="decimal" value={cost} onInput={(e) => setCost(e.currentTarget.value)} />
          </label>
          <label class="field">
            <span>
              Garage <span class="optional">optional</span>
            </span>
            <input value={garage} onInput={(e) => setGarage(e.currentTarget.value)} />
          </label>
          <label class="field span-2">
            <span>
              Note <span class="optional">optional</span>
            </span>
            <input value={note} onInput={(e) => setNote(e.currentTarget.value)} placeholder="Oil grade, parts, anything useful" />
          </label>
        </div>
        <p class="hint">
          {ctx.odometer != null
            ? `Odometer filled in from your last reading (${ctx.odometer.toLocaleString()} km). For a past service, enter the km at the time, or leave it empty if you don't know.`
            : 'Leave the odometer empty if you do not know it: only the time limit will count.'}
        </p>
      </div>

      {others.length > 0 && (
        <fieldset class="card svc-also">
          <legend>Also done at the same visit</legend>
          {others.map((s) => (
            <label key={s.item.id} class="check-row">
              <input type="checkbox" checked={also.includes(s.item.id!)} onChange={() => toggle(s.item.id!)} />
              <span class="check-name">{s.item.name}</span>
              {(s.state === 'overdue' || s.state === 'soon') && (
                <span class={`pill ${s.state === 'overdue' ? 'danger' : 'warn'}`}>{statusLine(s)}</span>
              )}
            </label>
          ))}
        </fieldset>
      )}

      {preview && (preview.dueKm != null || preview.dueDate) && (
        <div class="svc-preview" role="status">
          <strong>Next {status.item.name.toLowerCase()}</strong>
          <p>
            {dueLine(preview)}.
            {preview.dueDate && preview.kmDueDate
              ? ` At your usual distance per day the km limit comes around ${formatDay(preview.kmDueDate)}, so the ${preview.first === 'km' ? 'km limit' : 'date'} comes first.`
              : ''}
          </p>
        </div>
      )}

      {error && (
        <p class="issues error" role="alert">
          {error}
        </p>
      )}

      <div class="form-actions">
        <a class="btn outline" href={`#/service/${status.item.id}`}>
          Cancel
        </a>
        <button type="submit" class="btn primary">
          Save service
        </button>
      </div>
    </form>
  );
}
