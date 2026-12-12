import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { db } from './lib/db';

async function addFillup(date: string, km: string, litres: string, total: string) {
  fireEvent.click(await screen.findByText('+ Add a fill-up'));
  fireEvent.input(screen.getByLabelText('Date'), { target: { value: date } });
  fireEvent.input(screen.getByLabelText('Odometer (km)'), { target: { value: km } });
  fireEvent.input(screen.getByLabelText('Litres'), { target: { value: litres } });
  fireEvent.input(screen.getByLabelText(/Total paid/), { target: { value: total } });
  fireEvent.click(screen.getByText('Save'));
  await screen.findByText('+ Add a fill-up');
}

describe('App', () => {
  afterEach(() => cleanup());

  beforeEach(async () => {
    await db.fillups.clear();
    await db.cars.clear();
    window.location.hash = '';
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  });

  it('logs two full tanks and shows the consumption between them', async () => {
    render(<App />);
    expect(await screen.findByText('No fill-ups yet.')).toBeTruthy();

    await addFillup('2026-11-01', '152000', '30', '54');
    await addFillup('2026-11-15', '152600', '39,6', '71,28');

    await waitFor(() => expect(screen.getAllByText('6.60').length).toBeGreaterThan(0));
    expect(screen.getByText(/L\/100 km over 600 km/)).toBeTruthy();
    expect(await db.fillups.count()).toBe(2);
  });

  it('blocks saving without the odometer', async () => {
    render(<App />);
    fireEvent.click(await screen.findByText('+ Add a fill-up'));
    fireEvent.input(screen.getByLabelText('Litres'), { target: { value: '30' } });
    fireEvent.input(screen.getByLabelText(/Total paid/), { target: { value: '54' } });
    fireEvent.click(screen.getByText('Save'));
    expect(await screen.findByText('Enter the odometer reading in km.')).toBeTruthy();
    expect(await db.fillups.count()).toBe(0);
  });
});
