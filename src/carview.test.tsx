import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { CarScene } from './components/CarScene';
import { DEFAULT_PICTURE, mix, pictureOf } from './lib/carPicture';
import { db } from './lib/db';
import { CAR_MODE } from './lib/hooks';
import { live } from './lib/obd/session';

function headUnit() {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === CAR_MODE, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
}

describe('car picture', () => {
  it('falls back to a blue hatchback for a car without one, or with a broken one', () => {
    expect(pictureOf({})).toEqual(DEFAULT_PICTURE);
    expect(pictureOf({ picture: { body: 'boat' as never, paint: '#ffffff' } })).toEqual(DEFAULT_PICTURE);
    expect(pictureOf({ picture: { body: 'suv', paint: '#a3242b' } })).toEqual({ body: 'suv', paint: '#a3242b' });
  });

  it('mixes colours for the paint shading', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  });

  it('lights the brake lights and labels them as an estimate when braking', () => {
    render(<CarScene picture={DEFAULT_PICTURE} readings={{ speed: 40, rpm: 1500, coolant: 105 }} motion={{ kind: 'braking', g: -0.3, gear: 3, gearsLearned: 5 }} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('brake lights on (estimated)');
    expect(screen.getByText('Brake lights (est.)')).toBeTruthy();
    expect(screen.getByText('Engine warm · 105 °C')).toBeTruthy();
    cleanup();
  });
});

describe('Live tab on the head unit', () => {
  beforeEach(async () => {
    await db.cars.clear();
    localStorage.clear();
    window.location.hash = '/live';
    headUnit();
  });
  afterEach(async () => {
    await live.disconnect();
    cleanup();
  });

  it('opens on the car view and remembers a switch to numbers', async () => {
    render(<App />);
    fireEvent.click(await screen.findByText('Try it with demo data'));
    await screen.findByText(/g-force \(est\.\)/, {}, { timeout: 4000 });
    expect(screen.getByText('Not available yet:')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Numbers' }));
    await waitFor(() => expect(screen.queryByText(/g-force/)).toBeNull());
    expect(localStorage.getItem('health-car:live-view')).toBe('numbers');
  });
});

describe('Car tab', () => {
  beforeEach(async () => {
    await db.cars.clear();
    window.location.hash = '/car';
    headUnit();
  });
  afterEach(() => cleanup());

  it('saves the body shape and paint colour for this car', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Estate/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Red' }));
    await waitFor(async () => expect((await db.cars.toCollection().first())?.picture).toEqual({ body: 'estate', paint: '#a3242b' }));
  });
});
