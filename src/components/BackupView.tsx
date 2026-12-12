import { useState } from 'preact/hooks';
import { csvToFillups, download, exportBackup, fillupsToCsv, parseBackup, restoreBackup } from '../lib/backup';
import { sortFillups } from '../lib/calc';
import { db } from '../lib/db';
import type { Car, Fillup } from '../lib/model';
import { todayIso } from '../lib/numbers';
import { Icon } from './Icon';

interface Props {
  car: Car;
  fillups: Fillup[];
}

export function BackupView({ car, fillups }: Props) {
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function exportJson() {
    const backup = await exportBackup(db);
    download(`health-car-backup-${todayIso()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  }

  function exportCsv() {
    download(`health-car-fillups-${todayIso()}.csv`, fillupsToCsv(sortFillups(fillups)), 'text/csv');
  }

  async function importJson(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      const ok = confirm(
        `Replace all data on this device with the backup from ${backup.exportedAt.slice(0, 10)} (${backup.fillups.length} fill-ups)?`,
      );
      if (!ok) return;
      await restoreBackup(db, backup);
      setMessage({ kind: 'ok', text: `Restored ${backup.fillups.length} fill-ups.` });
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    }
  }

  async function importCsv(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const { fillups: rows, errors } = csvToFillups(await file.text(), car.id!);
    const known = new Set(fillups.map((f) => f.odometer));
    const fresh = rows.filter((r) => !known.has(r.odometer));
    const skipped = rows.length - fresh.length;
    if (fresh.length) await db.fillups.bulkAdd(fresh as Fillup[]);
    const parts = [`Added ${fresh.length} fill-ups.`];
    if (skipped) parts.push(`Skipped ${skipped} already logged at the same km.`);
    if (errors.length) parts.push(`${errors.length} problem(s): ${errors.slice(0, 3).join(' ')}`);
    setMessage({ kind: errors.length && !fresh.length ? 'error' : 'ok', text: parts.join(' ') });
  }

  return (
    <section class="form-wrap">
      <div class="card">
        <h2>Back up</h2>
        <p class="hint">
          Everything is stored only on this device. Export a backup now and then, and after a batch of fill-ups.
        </p>
        <div class="actions">
          <button class="btn primary" onClick={exportJson}>
            <Icon name="backup" size={20} />
            Download full backup (JSON)
          </button>
          <button class="btn outline" onClick={exportCsv} disabled={!fillups.length}>
            Download fill-ups (CSV)
          </button>
        </div>
      </div>

      <div class="card">
        <h2>Restore or import</h2>
        <div class="actions">
          <label class="btn tonal file-btn">
            <Icon name="upload" size={20} />
            Restore a full backup (replaces everything)
            <input type="file" accept="application/json,.json" onChange={importJson} />
          </label>
          <label class="btn outline file-btn">
            <Icon name="upload" size={20} />
            Import fill-ups from a CSV (adds to the log)
            <input type="file" accept="text/csv,.csv" onChange={importCsv} />
          </label>
        </div>
        <p class="hint">
          CSV columns: date, odometer_km, litres, total_price, and optionally full_tank, missed_previous, station, note,
          and tags (separated by |). Dates can be 2026-12-12 or 12/12/2026, decimals can use a comma, and the separator
          can be a comma or a semicolon.
        </p>
        {message && (
          <p class={message.kind === 'ok' ? 'notice ok' : 'notice error'} role="status">
            {message.text}
          </p>
        )}
      </div>
    </section>
  );
}
