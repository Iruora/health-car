import { useEffect, useState } from 'preact/hooks';
import { db } from '../lib/db';
import { useLiveQuery } from '../lib/hooks';
import type { Car, EngineScan } from '../lib/model';
import { dtcHint, dtcName, isManufacturerCode } from '../lib/obd/dtc';
import { live, useLive, type ScanResult } from '../lib/obd/session';
import { Icon } from './Icon';

function when(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function CodeRow({ code, tag }: { code: string; tag: 'Stored' | 'Pending' }) {
  const name = dtcName(code);
  const hint = dtcHint(code);
  return (
    <li class="dtc">
      <div class="dtc-top">
        <span class="num dtc-code">{code}</span>
        <span class={`pill ${tag === 'Stored' ? 'warn' : 'neutral'}`}>{tag}</span>
      </div>
      <div class="dtc-name">
        {name ?? (isManufacturerCode(code) ? 'Ford-specific code' : 'Generic code without a description here')}
      </div>
      {hint && <p class="dtc-hint">{hint}</p>}
      {!name && (
        <a class="link-small" href={`https://www.google.com/search?q=${encodeURIComponent(`${code} Ford Fiesta`)}`} target="_blank" rel="noreferrer">
          Search {code} for a Ford Fiesta
        </a>
      )}
      {tag === 'Pending' && <p class="dtc-hint">Seen once and not confirmed yet. It may go away on its own.</p>}
    </li>
  );
}

function toScan(carId: number, r: ScanResult, cleared = false): EngineScan {
  return { carId, at: r.at, mil: r.mil, stored: r.stored, pending: r.pending, monitors: r.monitors, freezeFrame: r.freezeFrame, ...(cleared ? { cleared } : {}) };
}

export function EngineCheckView({ car }: { car: Car }) {
  const state = useLive();
  const connected = state.phase === 'live';
  const [result, setResult] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState<'scan' | 'clear' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState(false);
  const history = useLiveQuery<EngineScan[]>(
    () => (car.id != null ? db.scans.where('carId').equals(car.id).reverse().sortBy('at').then((s) => s.slice(0, 10)) : []),
    [car.id],
    [],
  );

  async function scan() {
    setBusy('scan');
    setError(null);
    setSaved(false);
    try {
      setResult(await live.scan());
    } catch (e) {
      setError((e as Error).message || 'Reading the codes failed. Try again.');
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (connected && !result && !busy) void scan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  async function save() {
    if (!result) return;
    await db.scans.add(toScan(car.id!, result));
    setSaved(true);
  }

  async function clear() {
    if (!result) return;
    setBusy('clear');
    setError(null);
    try {
      // Keep a record of what was there before clearing.
      await db.scans.add(toScan(car.id!, result, true));
      await live.clearCodes();
      setConfirming(false);
      setResult(await live.scan());
      setSaved(false);
    } catch (e) {
      setError((e as Error).message || 'Clearing failed. Try again with the ignition on and the engine off.');
    } finally {
      setBusy(null);
    }
  }

  const ready = result?.monitors.filter((m) => m.complete).length ?? 0;
  const notReady = result?.monitors.filter((m) => !m.complete) ?? [];
  const anyCodes = !!result && (result.stored.length > 0 || result.pending.length > 0);

  return (
    <section class="engine-check">
      <div class="stack">
        {!connected && (
          <div class="card">
            <p>Connect the dongle on the Live screen to read the engine computer.</p>
            <div class="actions">
              <a class="btn primary" href="#/live">
                Go to Live
              </a>
            </div>
          </div>
        )}
        {connected && (
          <div class="actions engine-actions">
            <button class="btn outline" onClick={scan} disabled={!!busy}>
              {busy === 'scan' ? 'Reading…' : 'Scan again'}
            </button>
          </div>
        )}
        {error && (
          <p class="notice error" role="alert">
            {error}
          </p>
        )}
        {connected && busy === 'scan' && !result && <p class="hint">Reading the engine computer…</p>}

        {result && (
          <>
            <div class={`card mil-card${result.mil || result.stored.length ? ' on' : ''}`}>
              <span class="mil-icon">
                <Icon name={result.mil || anyCodes ? 'engine' : 'check'} size={26} />
              </span>
              <div>
                <strong>{result.mil ? 'Check-engine light is on' : anyCodes ? 'Check-engine light is off' : 'No fault codes'}</strong>
                <p class="muted">
                  {result.stored.length} stored, {result.pending.length} pending · read at{' '}
                  {new Date(result.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>

            {anyCodes && (
              <section class="card dtc-card">
                <ul class="dtcs">
                  {result.stored.map((c) => (
                    <CodeRow key={`s${c}`} code={c} tag="Stored" />
                  ))}
                  {result.pending.map((c) => (
                    <CodeRow key={`p${c}`} code={c} tag="Pending" />
                  ))}
                </ul>
                {result.freezeFrame && (
                  <p class="freeze">
                    When {result.freezeFrame.code} was set:{' '}
                    {[
                      result.freezeFrame.rpm != null ? `${Math.round(result.freezeFrame.rpm).toLocaleString()} rpm` : null,
                      result.freezeFrame.speed != null ? `${Math.round(result.freezeFrame.speed)} km/h` : null,
                      result.freezeFrame.coolant != null ? `coolant ${Math.round(result.freezeFrame.coolant)} °C` : null,
                      result.freezeFrame.load != null ? `load ${Math.round(result.freezeFrame.load)}%` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'no details recorded'}
                  </p>
                )}
              </section>
            )}

          </>
        )}
      </div>

      <div class="stack">
        {result && (
          <>
            {result.monitors.length > 0 && (
              <section class="card">
                <div class="section-row">
                  <h2>Inspection readiness</h2>
                  <span class={notReady.length ? 'warn-text' : 'ok-text'}>
                    {ready} of {result.monitors.length} ready
                  </span>
                </div>
                <p class="hint">
                  {notReady.length
                    ? `Not finished yet: ${notReady.map((m) => m.name.toLowerCase()).join(', ')}. A few days of mixed driving usually completes the tests.`
                    : 'All self-tests have finished, as the technical inspection expects.'}
                </p>
              </section>
            )}

            <div class="engine-buttons">
              <button class="btn outline" onClick={save} disabled={saved}>
                {saved ? (
                  <>
                    <Icon name="check" size={18} /> Saved
                  </>
                ) : (
                  'Save to history'
                )}
              </button>
              {anyCodes && (
                <button class="btn outline danger-outline" onClick={() => setConfirming(true)} disabled={!!busy}>
                  Clear codes…
                </button>
              )}
            </div>
            {confirming && (
              <div class="alert-card strong" role="alertdialog" aria-label="Clear the fault codes?">
                <h2>Clear all fault codes?</h2>
                <p>
                  The light goes off until the fault comes back, and the inspection self-tests start again. Don't clear just before
                  the technical inspection. A copy of these codes goes into the history first.
                </p>
                <div class="alert-actions">
                  <button class="btn" onClick={() => setConfirming(false)}>
                    Cancel
                  </button>
                  <button class="btn primary" onClick={clear} disabled={busy === 'clear'}>
                    {busy === 'clear' ? 'Clearing…' : 'Clear codes'}
                  </button>
                </div>
              </div>
            )}
            {!confirming && anyCodes && (
              <p class="hint">Clearing turns the light off until the fault returns, and resets readiness.</p>
            )}
          </>
        )}
        {history.length > 0 && (
          <section class="card">
            <h2>History</h2>
            <ul class="scan-history">
              {history.map((s) => (
                <li key={s.id}>
                  <span class="row-main">
                    <span class="row-title">{when(s.at)}</span>
                    <span class="row-detail">
                      {[...s.stored, ...s.pending.map((c) => `${c} (pending)`)].join(', ') || 'No codes'}
                      {s.cleared ? ' · cleared' : ''}
                    </span>
                  </span>
                  <button class="icon-btn danger" aria-label="Delete this entry" onClick={() => db.scans.delete(s.id!)}>
                    <Icon name="trash" size={20} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </section>
  );
}
