import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { db } from './lib/db';

async function addFillup(date: string, km: string, litres: string, total: string) {
  fireEvent.click(await screen.findByText('Add a fill-up'));
  fireEvent.input(await screen.findByLabelText('Date'), { target: { value: date } });
  fireEvent.input(screen.getByLabelText('Odometer (km)'), { target: { value: km } });
  fireEvent.input(screen.getByLabelText('Litres'), { target: { value: litres } });
  fireEvent.input(screen.getByLabelText(/Total paid/), { target: { value: total } });
  fireEvent.click(screen.getByText('Save fill-up'));
  await screen.findByText('Add a fill-up');
}

describe('App', () => {
  afterEach(() => cleanup());

  beforeEach(async () => {
    await db.fillups.clear();
    await db.cars.clear();
    window.location.hash = '';
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  it('logs two full tanks and shows the consumption between them', async () => {
    render(<App />);
    expect(await screen.findByText('No fill-ups yet.')).toBeTruthy();

    await addFillup('2026-11-01', '152000', '30', '54');
    await addFillup('2026-11-15', '152600', '39,6', '71,28');

    await waitFor(() => expect(screen.getAllByText('6.60').length).toBeGreaterThan(0));
    expect(screen.getByText('over 600 km')).toBeTruthy();
    expect(await db.fillups.count()).toBe(2);
  });

  it('blocks saving without the odometer', async () => {
    render(<App />);
    fireEvent.click(await screen.findByText('Add a fill-up'));
    fireEvent.input(await screen.findByLabelText('Litres'), { target: { value: '30' } });
    fireEvent.input(screen.getByLabelText(/Total paid/), { target: { value: '54' } });
    fireEvent.click(screen.getByText('Save fill-up'));
    expect(await screen.findByText('Enter the odometer reading in km.')).toBeTruthy();
    expect(await db.fillups.count()).toBe(0);
  });
});

describe('Consumption alerts', () => {
  afterEach(() => cleanup());
  beforeEach(async () => {
    await db.fillups.clear();
    await db.cars.clear();
    window.location.hash = '';
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  async function seed(values: number[]) {
    const { ensureCar } = await import('./lib/db');
    const car = await ensureCar();
    await db.fillups.add({
      carId: car.id!,
      date: '2026-01-01',
      odometer: 10000,
      litres: 30,
      totalPrice: 54,
      full: true,
      missedPrevious: false,
    });
    for (const [i, v] of values.entries()) {
      await db.fillups.add({
        carId: car.id!,
        date: `2026-02-${String(i + 2).padStart(2, '0')}`,
        odometer: 10000 + 500 * (i + 1),
        litres: v * 5,
        totalPrice: v * 9,
        full: true,
        missedPrevious: false,
      });
    }
  }

  it('shows an alert for a high tank, then clears it when tagged', async () => {
    await seed([6.5, 6.4, 6.6, 6.5, 7.8]);
    render(<App />);
    expect(await screen.findByText('Higher consumption on the last tank')).toBeTruthy();
    expect(screen.getByText(/20% above your usual 6.50/)).toBeTruthy();

    fireEvent.click(screen.getByText('Add a trip tag'));
    fireEvent.click(await screen.findByText('roof box'));
    fireEvent.click(screen.getByText('Save fill-up'));

    await screen.findByText('Add a fill-up');
    await waitFor(() => expect(screen.queryByText('Higher consumption on the last tank')).toBeNull());
    const last = await db.fillups.orderBy('odometer').last();
    expect(last?.tags).toEqual(['roof box']);
  });

  it('remembers a dismissal', async () => {
    await seed([6.5, 6.4, 6.6, 6.5, 7.8]);
    render(<App />);
    fireEvent.click(await screen.findByText('Dismiss'));
    await waitFor(() => expect(screen.queryByText('Higher consumption on the last tank')).toBeNull());
    const last = await db.fillups.orderBy('odometer').last();
    expect(last?.dismissedAlerts).toEqual(['spike']);
  });
});

describe('Layout and theme', () => {
  afterEach(() => cleanup());
  beforeEach(async () => {
    await db.fillups.clear();
    await db.cars.clear();
    localStorage.clear();
    window.location.hash = '';
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  it('switches between light and dark and remembers the choice', async () => {
    const { applyTheme } = await import('./lib/theme');
    applyTheme();
    render(<App />);
    const toggle = (await screen.findAllByLabelText(/Switch to (light|dark) theme/))[0];
    const before = document.documentElement.dataset.theme;
    fireEvent.click(toggle);
    const after = document.documentElement.dataset.theme;
    expect(after).not.toBe(before);
    expect(localStorage.getItem('health-car-theme')).toBe(after);
  });

  it('opens a fill-up for editing when its row is tapped, and deletes it from there', async () => {
    render(<App />);
    await addFillup('2026-11-01', '152000', '30', '54');
    fireEvent.click(await screen.findByRole('button', { name: /152,000 km/ }));
    expect(await screen.findByText(/Edit the fill-up of/)).toBeTruthy();
    vi.stubGlobal('confirm', () => true);
    fireEvent.click(screen.getByText('Delete'));
    await waitFor(async () => expect(await db.fillups.count()).toBe(0));
    expect(await screen.findByText('No fill-ups yet.')).toBeTruthy();
  });

  it('shows every section in the navigation', async () => {
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Sections' });
    for (const label of ['Fill-ups', 'Consumption', 'Service', 'Car']) expect(nav.textContent).toContain(label);
    expect(screen.getByLabelText('Add a fill-up')).toBeTruthy();
  });
});

describe('Service reminders', () => {
  afterEach(() => cleanup());
  beforeEach(async () => {
    await Promise.all([db.fillups.clear(), db.cars.clear(), db.serviceItems.clear(), db.serviceRecords.clear()]);
    window.location.hash = '';
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  it('starts with the default items, then logs a service and shows when it is next due', async () => {
    render(<App />);
    fireEvent.click(await screen.findByText('Service'));
    expect(await screen.findByText('Not logged yet')).toBeTruthy();
    fireEvent.click(await screen.findByText('Engine oil and filter'));
    expect(await screen.findByText('Every (km)')).toBeTruthy();
    fireEvent.click(screen.getByText('Log when it was done'));
    fireEvent.input(await screen.findByLabelText('Odometer (km)'), { target: { value: '150000' } });
    fireEvent.click(screen.getByText('Pollen filter'));
    fireEvent.click(screen.getByText('Save service'));
    await waitFor(async () => expect(await db.serviceRecords.count()).toBe(2));
    expect(await screen.findByText('History')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('.svc-next-sub')?.textContent).toMatch(/At 170,000 km/));
  });

  it('shows an overdue item on the fill-ups screen and as a badge', async () => {
    const { ensureCar, ensureServiceItems } = await import('./lib/db');
    const car = await ensureCar();
    await ensureServiceItems(car);
    const fluid = (await db.serviceItems.toArray()).find((i) => i.name === 'Brake fluid')!;
    await db.serviceRecords.add({ carId: car.id!, itemId: fluid.id!, date: '2020-01-01' });
    render(<App />);
    expect(await screen.findByText('Brake fluid is overdue')).toBeTruthy();
    expect(screen.getByLabelText('1 need attention')).toBeTruthy();
  });

  it('edits an interval', async () => {
    const { ensureCar, ensureServiceItems } = await import('./lib/db');
    const car = await ensureCar();
    await ensureServiceItems(car);
    const oil = (await db.serviceItems.toArray()).find((i) => i.name === 'Engine oil and filter')!;
    window.location.hash = `/service/${oil.id}`;
    render(<App />);
    fireEvent.input(await screen.findByLabelText('Every (km)'), { target: { value: '15 000' } });
    fireEvent.click(screen.getByText('Save interval'));
    await waitFor(async () => expect((await db.serviceItems.get(oil.id!))?.intervalKm).toBe(15000));
  });
});
