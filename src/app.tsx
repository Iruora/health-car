import { useEffect, useState } from 'preact/hooks';
import { db, ensureCar } from './lib/db';
import { useHashRoute, useLiveQuery } from './lib/hooks';
import type { Car, Fillup } from './lib/model';
import { setThemePref, useTheme } from './lib/theme';
import { Icon, type IconName } from './components/Icon';
import { LogView } from './components/LogView';
import { StatsView } from './components/StatsView';
import { CarView } from './components/CarView';
import { BackupView } from './components/BackupView';
import { FillupForm } from './components/FillupForm';

const TABS: { id: string; label: string; icon: IconName }[] = [
  { id: 'log', label: 'Fill-ups', icon: 'fuel' },
  { id: 'stats', label: 'Consumption', icon: 'chart' },
  { id: 'car', label: 'Car', icon: 'car' },
  { id: 'backup', label: 'Backup', icon: 'backup' },
];

const TITLES: Record<string, string> = {
  log: 'Fill-ups',
  add: 'New fill-up',
  stats: 'Consumption',
  car: 'Car',
  backup: 'Backup',
};

export function App() {
  const [rawRoute, go] = useHashRoute('log');
  const route = rawRoute in TITLES ? rawRoute : 'log';
  const [ready, setReady] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    ensureCar().then(() => setReady(true));
  }, []);

  useEffect(() => {
    document.querySelector('.content')?.scrollTo?.(0, 0);
    window.scrollTo?.(0, 0);
  }, [route]);

  const car = useLiveQuery<Car | undefined>(() => db.cars.orderBy('id').first(), [], undefined);
  const fillups = useLiveQuery<Fillup[]>(
    () => (car?.id != null ? db.fillups.where('carId').equals(car.id).toArray() : []),
    [car?.id],
    [],
  );

  if (!ready || !car) return <div class="loading">Loading…</div>;

  const odometer = fillups.length ? Math.max(...fillups.map((f) => f.odometer)) : null;
  const subtitle = [car.name, odometer != null ? `${odometer.toLocaleString()} km` : null].filter(Boolean).join(' · ');
  const active = route === 'add' ? 'log' : route;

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
          {route === 'add' && (
            <a href="#/log" class="icon-btn" aria-label="Back to fill-ups">
              <Icon name="back" />
            </a>
          )}
          <div class="topbar-text">
            <h1>{TITLES[route]}</h1>
            <span class="subtitle">{subtitle}</span>
          </div>
          <button
            class="icon-btn topbar-theme"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => setThemePref(theme === 'dark' ? 'light' : 'dark')}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </header>

        <main class="content">
          {route === 'add' ? (
            <FillupForm car={car} fillups={fillups} onDone={() => go('log')} />
          ) : route === 'stats' ? (
            <StatsView car={car} fillups={fillups} />
          ) : route === 'car' ? (
            <CarView car={car} />
          ) : route === 'backup' ? (
            <BackupView car={car} fillups={fillups} />
          ) : (
            <LogView car={car} fillups={fillups} />
          )}
        </main>
      </div>
    </div>
  );
}
