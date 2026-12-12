import { useState } from 'preact/hooks';
import { db } from '../lib/db';
import type { Car, ServiceItem } from '../lib/model';
import { formatDay, formatMoney, parseNumber } from '../lib/numbers';
import { formatMonth, statusLine, type ServiceStatus } from '../lib/service';
import { Icon } from './Icon';

interface Props {
  car: Car;
  /** Missing when adding a new item. */
  status?: ServiceStatus;
  itemCount: number;
  onExport: (s: ServiceStatus) => void;
  onClose: () => void;
}

const STATE_PILL = {
  overdue: ['danger', 'Overdue'],
  soon: ['warn', 'Due soon'],
  ok: ['ok', 'Up to date'],
  unknown: ['neutral', 'Not logged yet'],
} as const;

function months(m: number): string {
  if (m % 12 === 0) return `${m / 12} y`;
  return m >= 12 ? `${Math.floor(m / 12)} y ${m % 12} m` : `${m} m`;
}

export function ServiceItemView({ car, status, itemCount, onExport, onClose }: Props) {
  const item = status?.item;
  const [name, setName] = useState(item?.name ?? '');
  const [km, setKm] = useState(item?.intervalKm ? String(item.intervalKm) : '');
  const [mo, setMo] = useState(item?.intervalMonths ? String(item.intervalMonths) : '');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(e: Event) {
    e.preventDefault();
    const intervalKm = km.trim() ? parseNumber(km) : null;
    const intervalMonths = mo.trim() ? parseNumber(mo) : null;
    if (!name.trim()) return setError('Give the item a name.');
    if ((km.trim() && (intervalKm == null || intervalKm <= 0)) || (mo.trim() && (intervalMonths == null || intervalMonths <= 0)))
      return setError('Intervals must be positive numbers.');
    if (intervalKm == null && intervalMonths == null) return setError('Enter a km interval, a time interval, or both.');
    const patch: Partial<ServiceItem> = {
      name: name.trim(),
      intervalKm: intervalKm != null ? Math.round(intervalKm) : undefined,
      intervalMonths: intervalMonths != null ? Math.round(intervalMonths) : undefined,
    };
    setError(null);
    if (item?.id != null) {
      await db.serviceItems.update(item.id, patch);
      setSaved(true);
    } else {
      const id = await db.serviceItems.add({ carId: car.id!, order: itemCount, ...patch } as ServiceItem);
      window.location.hash = `/service/${id}`;
    }
  }

  async function removeItem() {
    if (!item?.id) return;
    if (!confirm(`Remove "${item.name}" and its history?`)) return;
    await db.transaction('rw', db.serviceItems, db.serviceRecords, async () => {
      await db.serviceRecords.where('itemId').equals(item.id!).delete();
      await db.serviceItems.delete(item.id!);
    });
    onClose();
  }

  async function removeRecord(id: number) {
    if (confirm('Delete this entry from the history?')) await db.serviceRecords.delete(id);
  }

  const s = status;
  const [pillCls, pillText] = s ? STATE_PILL[s.state] : STATE_PILL.unknown;
  const lastWithKm = s?.history.find((r) => r.odometer != null);

  return (
    <section class="service-item">
      <div class="stack">
        {s && (
          <div class={`card svc-next ${s.state}`}>
            <div class="hero-top">
              <span class="eyebrow">Next due</span>
              <span class={`pill ${pillCls}`}>{pillText}</span>
            </div>
            {s.estimatedDate ? (
              <>
                <div class="svc-next-date num">
                  {s.first === 'km' ? '~' : ''}
                  {formatMonth(s.estimatedDate)}
                </div>
                <p class="svc-next-sub">
                  {statusLine(s)}
                  {s.dueKm != null && s.dueDate
                    ? `. At ${s.dueKm.toLocaleString()} km or on ${formatDay(s.dueDate)}: the ${s.first === 'km' ? 'km limit' : 'date'} comes first.`
                    : s.dueKm != null
                      ? `, at ${s.dueKm.toLocaleString()} km.`
                      : '.'}
                </p>
              </>
            ) : s.dueKm != null ? (
              <>
                <div class="svc-next-date num">{s.dueKm.toLocaleString()} km</div>
                <p class="svc-next-sub">{statusLine(s)}. Log a few fill-ups to estimate a date.</p>
              </>
            ) : (
              <p class="svc-next-sub">Log when this was last done to start its reminders.</p>
            )}

            {(s.timeFraction != null || s.kmFraction != null) && (
              <div class="svc-bars">
                {s.timeFraction != null && s.item.intervalMonths && s.last && (
                  <div>
                    <span class="label">Time used</span>
                    <div class="bar" aria-hidden="true">
                      <i style={{ width: `${Math.min(100, Math.round(s.timeFraction * 100))}%` }} />
                    </div>
                    <span class="label">
                      {months(Math.min(Math.round(s.timeFraction * s.item.intervalMonths), s.item.intervalMonths))} of {months(s.item.intervalMonths)}
                    </span>
                  </div>
                )}
                {s.kmFraction != null && s.item.intervalKm && lastWithKm?.odometer != null && (
                  <div>
                    <span class="label">Distance used</span>
                    <div class="bar km" aria-hidden="true">
                      <i style={{ width: `${Math.min(100, Math.round(s.kmFraction * 100))}%` }} />
                    </div>
                    <span class="label">
                      {Math.round(s.kmFraction * s.item.intervalKm).toLocaleString()} of {s.item.intervalKm.toLocaleString()} km
                    </span>
                  </div>
                )}
              </div>
            )}

            {s.estimatedDate && (
              <button class="btn outline block" onClick={() => onExport(s)}>
                <Icon name="calendar" size={20} />
                Add to my calendar
              </button>
            )}
          </div>
        )}

        <form class="card form" onSubmit={save}>
          <h2>{item ? 'Interval' : 'New item'}</h2>
          <label class="field">
            Name
            <input value={name} onInput={(e) => (setSaved(false), setName(e.currentTarget.value))} placeholder="Gearbox oil" />
          </label>
          <div class="fields">
            <label class="field">
              Every (km)
              <input inputMode="numeric" value={km} onInput={(e) => (setSaved(false), setKm(e.currentTarget.value))} />
            </label>
            <label class="field">
              Or every (months)
              <input inputMode="numeric" value={mo} onInput={(e) => (setSaved(false), setMo(e.currentTarget.value))} />
            </label>
          </div>
          <p class="hint">
            Whichever comes first. Leave one empty to use only the other. The reminder starts when 10% of the interval
            is left.
          </p>
          {item?.preset && <p class="hint warn-text">Default from Ford's typical schedule. Check your service book.</p>}
          {error && (
            <p class="issues error" role="alert">
              {error}
            </p>
          )}
          <div class="actions end">
            {saved && (
              <span class="saved" role="status">
                <Icon name="check" size={18} />
                Saved
              </span>
            )}
            <button type="submit" class="btn primary">
              {item ? 'Save interval' : 'Add item'}
            </button>
          </div>
        </form>
      </div>

      {s && (
        <div class="stack">
          <div class="card table-card">
            <h2>History</h2>
            {s.history.length === 0 ? (
              <p class="hint pad">Nothing logged yet.</p>
            ) : (
              <ul class="svc-history">
                {s.history.map((r) => (
                  <li key={r.id}>
                    <div class="row-main">
                      <div class="row-title">
                        {formatDay(r.date)}
                        {r.odometer != null && <span class="muted"> · {r.odometer.toLocaleString()} km</span>}
                      </div>
                      {(r.garage || r.note) && <div class="row-detail">{[r.garage, r.note].filter(Boolean).join(' · ')}</div>}
                    </div>
                    {r.cost != null && <span class="num">{formatMoney(r.cost, car.currency, 0)}</span>}
                    <button class="icon-btn danger" aria-label={`Delete the entry of ${formatDay(r.date)}`} onClick={() => removeRecord(r.id!)}>
                      <Icon name="trash" size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div class="form-actions">
            <button type="button" class="btn danger" onClick={removeItem}>
              Remove item
            </button>
            <a class="btn primary" href={`#/service/${s.item.id}/done`}>
              <Icon name="check" size={20} />
              {s.history.length ? 'Log it as done' : 'Log when it was done'}
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
