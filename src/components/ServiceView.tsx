import type { Car } from '../lib/model';
import { dueLine, formatInterval, leftLine, needsAttention, statusLine, type ServiceStatus } from '../lib/service';
import { formatDay } from '../lib/numbers';
import { Icon } from './Icon';

interface Props {
  car: Car;
  statuses: ServiceStatus[];
  onExport: () => void;
}

function pct(f: number | null): string {
  return `${Math.round(Math.min(1, Math.max(0, f ?? 0)) * 100)}%`;
}

function lastDone(s: ServiceStatus): string {
  if (!s.last) return '';
  const km = s.last.odometer != null ? ` at ${s.last.odometer.toLocaleString()} km` : '';
  return `last done ${formatDay(s.last.date)}${km}`;
}

export function ServiceView({ statuses, onExport }: Props) {
  const due = needsAttention(statuses);
  const ok = statuses.filter((s) => s.state === 'ok');
  const unknown = statuses.filter((s) => s.state === 'unknown');
  const overdue = due.filter((s) => s.state === 'overdue').length;
  const soon = due.length - overdue;
  const canExport = statuses.some((s) => s.estimatedDate);

  return (
    <section class="service-layout">
      <div class="stack">
        {statuses.length > 0 && (
          <div class="svc-counts" aria-label="Summary">
            {overdue > 0 && <span class="pill danger">{overdue} overdue</span>}
            {soon > 0 && <span class="pill warn">{soon} due soon</span>}
            {ok.length > 0 && <span class="pill ok">{ok.length} OK</span>}
            {unknown.length > 0 && <span class="pill neutral">{unknown.length} not logged</span>}
          </div>
        )}

        {due.length > 0 && (
          <section class="svc-due" aria-label="Needs attention">
            {due.map((s) => (
              <div key={s.item.id} class={`svc-card ${s.state}`}>
                <div class="svc-card-top">
                  <a class="svc-card-main" href={`#/service/${s.item.id}`}>
                    <span class="svc-chip">
                      <Icon name="wrench" size={20} />
                    </span>
                    <span class="svc-text">
                      <span class="svc-name">{s.item.name}</span>
                      <span class="svc-status">{statusLine(s)}</span>
                    </span>
                  </a>
                  <a class="btn outline svc-done" href={`#/service/${s.item.id}/done`} aria-label={`Log ${s.item.name} as done`}>
                    <Icon name="check" size={18} />
                    Done
                  </a>
                </div>
                <div class="svc-card-foot">
                  <div class="bar" aria-hidden="true">
                    <i style={{ width: pct(s.usedFraction) }} />
                  </div>
                  <p class="svc-detail">
                    {dueLine(s) || formatInterval(s.item)}
                    {s.last ? ` · ${lastDone(s)}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </section>
        )}

        {due.length === 0 && ok.length > 0 && (
          <div class="card svc-allgood">
            <Icon name="check" />
            <p>Nothing due soon.</p>
          </div>
        )}

        {canExport && (
          <button class="btn outline block svc-export" onClick={onExport}>
            <Icon name="calendar" size={22} />
            Export all to calendar
          </button>
        )}
      </div>

      <div class="stack">
        {ok.length > 0 && (
          <>
            <div class="section-head">
              <h2>Up to date</h2>
              <a href="#/service/new" class="link-small">
                + Add an item
              </a>
            </div>
            <ul class="list svc-list">
              {ok.map((s) => (
                <li key={s.item.id}>
                  <a class="svc-row" href={`#/service/${s.item.id}`}>
                    <span class="dot ok" aria-hidden="true" />
                    <span class="svc-row-name">{s.item.name}</span>
                    <span class="svc-row-left">{leftLine(s)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}

        {unknown.length > 0 && (
          <>
            <div class="section-head">
              <h2>Not logged yet</h2>
              {ok.length === 0 && (
                <a href="#/service/new" class="link-small">
                  + Add an item
                </a>
              )}
            </div>
            <p class="hint">
              Tap an item and log when it was last done, even roughly, to start its reminders. The intervals are
              Ford's typical ones for this Fiesta: check them against your service book.
            </p>
            <ul class="list svc-list">
              {unknown.map((s) => (
                <li key={s.item.id}>
                  <a class="svc-row" href={`#/service/${s.item.id}`}>
                    <span class="dot" aria-hidden="true" />
                    <span class="svc-row-name">{s.item.name}</span>
                    <span class="svc-row-left">{formatInterval(s.item).replace('Every ', '')}</span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}

        {statuses.length === 0 && (
          <div class="card empty">
            <p>No service items.</p>
            <p class="hint">
              <a href="#/service/new">Add an item</a> such as an oil change, with its interval in km or months.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
