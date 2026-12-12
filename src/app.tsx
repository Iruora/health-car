import { useEffect, useState } from 'preact/hooks';
import { db, ensureCar, ensureServiceItems } from './lib/db';
import { useHashRoute, useLiveQuery } from './lib/hooks';
import type { Car, Fillup } from './lib/model';
import { setThemePref, useTheme } from './lib/theme';
import { Icon, type IconName } from './components/Icon';
import { LogView } from './components/LogView';
import { StatsView } from './components/StatsView';
import { CarView } from './components/CarView';
import { FillupForm } from './components/FillupForm';
import { ServiceView } from './components/ServiceView';
import { ServiceItemView } from './components/ServiceItemView';
import { ServiceDoneForm } from './components/ServiceDoneForm';
import { useService } from './lib/useService';
import { needsAttention, type ServiceStatus } from './lib/service';
import { buildIcs } from './lib/calendar';
import { download } from './lib/backup';
import { todayIso } from './lib/numbers';
import { LiveAlerts, LiveView, liveSubtitle } from './components/LiveView';
import { EngineCheckView } from './components/EngineCheckView';
import { live, useLive } from './lib/obd/session';

const TABS: { id: string; label: string; icon: IconName }[] = [
  { id: 'log', label: 'Fill-ups', icon: 'fuel' },
  { id: 'stats', label: 'Consumption', icon: 'chart' },
  { id: 'live', label: 'Live', icon: 'gauge' },
  { id: 'service', label: 'Service', icon: 'wrench' },
  { id: 'car', label: 'Car', icon: 'car' },
];

const TITLES: Record<string, string> = {
  log: 'Fill-ups',
  add: 'New fill-up',
  stats: 'Consumption',
  live: 'Live',
  service: 'Service',
  car: 'Car',
  backup: 'Car',
};

export function App() {
  const [rawRoute, go] = useHashRoute('log');
  const [head, sub, action] = rawRoute.split('/');
  const route = head in TITLES ? head : 'log';
  const [ready, setReady] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    ensureCar().then(() => setReady(true));
  }, []);

  useEffect(() => {
    document.querySelector('.content')?.scrollTo?.(0, 0);
    window.scrollTo?.(0, 0);
  }, [rawRoute]);

  const car = useLiveQuery<Car | undefined>(() => db.cars.orderBy('id').first(), [], undefined);
  const fillups = useLiveQuery<Fillup[]>(
    () => (car?.id != null ? db.fillups.where('carId').equals(car.id).toArray() : []),
    [car?.id],
    [],
  );

  useEffect(() => {
    if (car && !car.serviceSeeded) ensureServiceItems(car);
  }, [car]);

  const service = useService(car, fillups);
  const liveState = useLive();

  useEffect(() => {
    if (car) live.setCar(car);
  }, [car]);

  if (!ready || !car) return <div class="loading">Loading…</div>;

  const odometer = fillups.length ? Math.max(...fillups.map((f) => f.odometer)) : null;
  const subtitle = [car.name, odometer != null ? `${odometer.toLocaleString()} km` : null].filter(Boolean).join(' · ');
  const active = route === 'add' ? 'log' : route === 'backup' ? 'car' : route;
  const attention = needsAttention(service.statuses);
  const overdue = attention.filter((x) => x.state === 'overdue');

  const itemStatus = route === 'service' && sub && sub !== 'new' ? service.statuses.find((x) => String(x.item.id) === sub) : undefined;
  const serviceMode = route !== 'service' ? null : sub === 'new' ? 'new' : itemStatus ? (action === 'done' ? 'done' : 'item') : 'list';
  const engineCheck = route === 'live' && sub === 'check';
  const title = engineCheck
    ? 'Engine check'
    : serviceMode === 'new'
      ? 'New service item'
      : serviceMode === 'done'
        ? 'Log a service'
        : serviceMode === 'item'
          ? itemStatus!.item.name
          : TITLES[route];
  const pageSubtitle = route === 'live' ? (liveSubtitle(liveState) ?? subtitle) : serviceMode === 'done' ? itemStatus!.item.name : subtitle;
  const backHref = engineCheck
    ? '#/live'
    : route === 'add'
      ? '#/log'
      : serviceMode === 'done'
        ? `#/service/${sub}`
        : serviceMode === 'item' || serviceMode === 'new'
          ? '#/service'
          : null;
  const liveDot = liveState.phase === 'live' ? (liveState.alerts.some((a) => a.level === 'danger') ? 'danger' : liveState.alerts.length ? 'warn' : 'ok') : null;

  function exportCalendar(only?: ServiceStatus) {
    const list = only ? [only] : service.statuses;
    const name = only ? only.item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'service';
    download(`health-car-${name}-${todayIso()}.ics`, buildIcs(car!, list), 'text/calendar');
  }

  return (
    <div class="shell">
      <nav class="nav" aria-label="Sections">
        <a href="#/add" class="nav-add" aria-label="Add a fill-up" title="Add a fill-up">
          <Icon name="plus" size={28} />
        </a>
        {TABS.map((t) => (
          <a key={t.id} href={`#/${t.id}`} class="nav-item" aria-current={active === t.id ? 'page' : undefined}>
            <span class="nav-icon">
              <Icon name={t.icon} />
              {t.id === 'live' && liveDot && <span class={`live-dot ${liveDot}`} aria-label={liveDot === 'ok' ? 'Connected' : 'Live alert'} />}
              {t.id === 'service' && attention.length > 0 && (
                <span class={overdue.length ? 'badge danger' : 'badge'} aria-label={`${attention.length} need attention`}>
                  {attention.length}
                </span>
              )}
            </span>
            <span class="nav-label">{t.label}</span>
          </a>
        ))}
        <button
          class="icon-btn nav-theme"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={() => setThemePref(theme === 'dark' ? 'light' : 'dark')}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
      </nav>

      <div class="page">
        <header class="topbar">
          {backHref && (
            <a href={backHref} class="icon-btn" aria-label="Back">
              <Icon name="back" />
            </a>
          )}
          <div class="topbar-text">
            <h1 class={title.length > 22 ? 'long' : undefined}>{title}</h1>
            <span class="subtitle">{pageSubtitle}</span>
          </div>
          {serviceMode === 'list' && service.statuses.some((x) => x.estimatedDate) && (
            <button class="icon-btn topbar-cal" aria-label="Export reminders to my calendar" title="Export to calendar" onClick={() => exportCalendar()}>
              <Icon name="calendar" />
            </button>
          )}
          <button
            class="icon-btn topbar-theme"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => setThemePref(theme === 'dark' ? 'light' : 'dark')}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </header>

        <main class="content">
          {route !== 'live' && liveState.phase === 'live' && (
            <div class="live-alerts-anywhere">
              <LiveAlerts state={liveState} compact />
            </div>
          )}
          {engineCheck ? (
            <EngineCheckView car={car} />
          ) : route === 'live' ? (
            <LiveView car={car} />
          ) : route === 'add' ? (
            <FillupForm car={car} fillups={fillups} onDone={() => go('log')} />
          ) : route === 'stats' ? (
            <StatsView car={car} fillups={fillups} />
          ) : route === 'car' || route === 'backup' ? (
            <CarView car={car} fillups={fillups} />
          ) : serviceMode === 'done' ? (
            <ServiceDoneForm
              key={sub}
              car={car}
              status={itemStatus!}
              statuses={service.statuses}
              ctx={service.ctx}
              onDone={() => go(`service/${sub}`)}
            />
          ) : serviceMode === 'item' || serviceMode === 'new' ? (
            <ServiceItemView
              key={sub}
              car={car}
              status={itemStatus}
              itemCount={service.items.length}
              onExport={exportCalendar}
              onClose={() => go('service')}
            />
          ) : route === 'service' ? (
            <ServiceView car={car} statuses={service.statuses} onExport={() => exportCalendar()} />
          ) : (
            <LogView car={car} fillups={fillups} overdue={overdue} />
          )}
        </main>
      </div>
    </div>
  );
}
