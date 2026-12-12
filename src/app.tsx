import { useEffect, useState } from 'preact/hooks';
import { db, ensureCar } from './lib/db';
import { useHashRoute, useLiveQuery } from './lib/hooks';
import type { Car, Fillup } from './lib/model';
import { LogView } from './components/LogView';
import { StatsView } from './components/StatsView';
import { CarView } from './components/CarView';
import { BackupView } from './components/BackupView';

const TABS = [
  { id: 'log', label: 'Fill-ups' },
  { id: 'stats', label: 'Consumption' },
  { id: 'car', label: 'Car' },
  { id: 'backup', label: 'Backup' },
] as const;

export function App() {
  const [route, go] = useHashRoute('log');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    ensureCar().then(() => setReady(true));
  }, []);

  const car = useLiveQuery<Car | undefined>(() => db.cars.orderBy('id').first(), [], undefined);
  const fillups = useLiveQuery<Fillup[]>(
    () => (car?.id != null ? db.fillups.where('carId').equals(car.id).toArray() : []),
    [car?.id],
    [],
  );

  if (!ready || !car) return <div class="loading">Loading…</div>;

  return (
    <div class="shell">
      <header class="topbar">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={28} height={28} />
        <h1>Health'car</h1>
        <span class="car-name">{car.name}</span>
      </header>
      <nav class="tabs" aria-label="Sections">
        {TABS.map((t) => (
          <a
            key={t.id}
            href={`#/${t.id}`}
            class={route === t.id ? 'tab active' : 'tab'}
            aria-current={route === t.id ? 'page' : undefined}
          >
            {t.label}
          </a>
        ))}
      </nav>
      <main class="content">
        {route === 'stats' ? (
          <StatsView car={car} fillups={fillups} />
        ) : route === 'car' ? (
          <CarView car={car} />
        ) : route === 'backup' ? (
          <BackupView car={car} fillups={fillups} />
        ) : (
          <LogView car={car} fillups={fillups} onShowStats={() => go('stats')} />
        )}
      </main>
    </div>
  );
}
