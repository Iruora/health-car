import { useEffect, useState } from 'preact/hooks';

export type ThemePref = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

const KEY = 'health-car-theme';
const listeners = new Set<() => void>();
const media = () =>
  typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function resolveTheme(pref: ThemePref = getThemePref()): Theme {
  if (pref !== 'system') return pref;
  return media()?.matches === false ? 'light' : 'dark';
}

/** Sets data-theme on <html> and the browser's theme colour to match. */
export function applyTheme(): void {
  const theme = resolveTheme();
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0d1117' : '#f3f5f9');
  listeners.forEach((l) => l());
}

export function setThemePref(pref: ThemePref): void {
  try {
    if (pref === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
  applyTheme();
}

let watching = false;
function watchSystem() {
  if (watching) return;
  watching = true;
  media()?.addEventListener?.('change', () => {
    if (getThemePref() === 'system') applyTheme();
  });
}

/** The saved preference and the theme in effect; re-renders when either changes. */
export function useTheme(): { pref: ThemePref; theme: Theme } {
  const read = () => ({ pref: getThemePref(), theme: resolveTheme() });
  const [state, setState] = useState(read);
  useEffect(() => {
    watchSystem();
    const l = () => setState(read());
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return state;
}
