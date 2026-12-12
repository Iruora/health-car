import { useEffect, useRef } from 'preact/hooks';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { AnalyzedSegment } from '../lib/alerts';
import { useTheme } from '../lib/theme';

interface Props {
  segments: AnalyzedSegment[];
  /** endIds of tanks flagged as well above usual. */
  flagged: ReadonlySet<number>;
  /** endIds of flagged tanks that a trip tag explains. */
  explained?: ReadonlySet<number>;
}

function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Taller on big screens, shorter on phones. */
function chartHeight(width: number): number {
  return Math.round(Math.min(360, Math.max(200, width * 0.42)));
}

/** L/100 km per tank over time, the usual level as a dashed line, flagged tanks in red, explained ones in grey. */
export function ConsumptionChart({ segments, flagged, explained }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();

  useEffect(() => {
    const el = box.current;
    if (!el || segments.length === 0) return;
    const xs = segments.map((s) => Date.parse(s.endDate) / 1000);
    const ys = segments.map((s) => Math.round(s.lPer100km * 100) / 100);
    const usual = segments.map((s) => (s.baseline != null ? Math.round(s.baseline * 100) / 100 : null));
    const hot = segments.map((s, i) => (flagged.has(s.endId) && !explained?.has(s.endId) ? ys[i] : null));
    const calm = segments.map((s, i) => (explained?.has(s.endId) ? ys[i] : null));
    const accent = cssVar('--accent', '#5b9dff');
    const muted = cssVar('--muted', '#9aa6b5');
    const danger = cssVar('--danger', '#ff6b6b');
    const surface = cssVar('--surface', '#161b23');
    const grid = cssVar('--grid', 'rgba(128,128,128,0.2)');
    const font = `13px ${cssVar('--font', 'system-ui')}`;
    const axis = { stroke: muted, font, grid: { stroke: grid, width: 1 }, ticks: { show: false } };
    const dots = (fill: string, size: number) => ({ show: true, size, fill, stroke: surface, width: 2 });

    const width = el.clientWidth;
    const opts: uPlot.Options = {
      width,
      height: chartHeight(width),
      legend: { show: false },
      cursor: { drag: { x: false, y: false }, points: { size: 10 } },
      scales: { x: { time: true } },
      axes: [axis, { ...axis, size: 48 }],
      series: [
        {},
        { label: 'L/100 km', stroke: accent, width: 2.5, points: { show: true, size: 8, fill: accent } },
        { label: 'Usual', stroke: muted, width: 1.5, dash: [6, 6], points: { show: false } },
        { label: 'Flagged', stroke: danger, width: 0, paths: () => null, points: dots(danger, 14) },
        { label: 'Explained', stroke: muted, width: 0, paths: () => null, points: dots(muted, 12) },
      ],
    };
    const plot = new uPlot(opts, [xs, ys, usual, hot, calm], el);
    const ro = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height: chartHeight(el.clientWidth) }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      plot.destroy();
    };
  }, [segments, flagged, explained, theme]);

  if (segments.length === 0) {
    return <p class="hint">The chart appears once two full tanks are logged in this period.</p>;
  }
  return <div ref={box} class="chart" role="img" aria-label="Fuel consumption per tank, L/100 km" />;
}
