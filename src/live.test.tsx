import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { db } from './lib/db';
import { live } from './lib/obd/session';

describe('Live tab', () => {
  beforeEach(async () => {
    await db.cars.clear();
    await db.fillups.clear();
    await db.scans.clear();
    await db.trips.clear();
    window.location.hash = '/live';
    // Phone layout: no charts, no car mode.
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(async () => {
    await live.disconnect();
    cleanup();
  });

  it('explains how to connect and says when the browser has no Bluetooth', async () => {
    render(<App />);
    expect(await screen.findByText('Connect your OBD-II dongle')).toBeTruthy();
    expect(screen.getByText(/no Bluetooth support/)).toBeTruthy();
    expect(screen.getByText('Not connected')).toBeTruthy();
  });

  it('runs on demo data, records a trip and reads fault codes', async () => {
    render(<App />);
    fireEvent.click(await screen.findByText('Try it with demo data'));
    await screen.findByText('Engine speed, rpm', {}, { timeout: 4000 });
    await waitFor(() => expect(screen.getByText(/Connected · Demo dongle/)).toBeTruthy());

    fireEvent.click(screen.getByText('Record this trip'));
    await screen.findByText(/Stop recording/);

    window.location.hash = '/live/check';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(await screen.findByText('P0171', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText('Fuel mixture too lean (bank 1)')).toBeTruthy();
    expect(screen.getByText(/of 7 ready/)).toBeTruthy();

    fireEvent.click(screen.getByText('Clear codes…'));
    fireEvent.click(await screen.findByText('Clear codes'));
    expect(await screen.findByText('No fault codes', {}, { timeout: 4000 })).toBeTruthy();
    expect(await db.scans.count()).toBe(1);
    expect((await db.scans.toArray())[0]).toMatchObject({ stored: ['P0171'], cleared: true });
  });
});
