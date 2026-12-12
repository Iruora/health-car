import { useEffect, useRef } from 'preact/hooks';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { AnalyzedSegment } from '../lib/alerts';

interface Props {
  segments: AnalyzedSegment[];
  /** endIds of tanks flagged as well above usual. */
  flagged: ReadonlySet<number>;
}

function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** L/100 km per tank over time, the usual level as a dashed line, flagged tanks in red. */
export function ConsumptionChart({ segments, flagged }: Props) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || segments.length === 0) return;
    const xs = segments.map((s) => Date.parse(s.endDate) / 1000);
    const ys = segments.map((s) => Math.round(s.lPer100km * 100) / 100);
    const usual = segments.map((s) => (s.baseline != null ? Math.round(s.baseline * 100) / 100 : null));
    const hot = segments.map((s, i) => (flagged.has(s.endId) ? ys[i] : null));
    const accent = cssVar('--accent', '#1f6feb');
    const muted = cssVar('--muted', '#8b949e');
    const danger = cssVar('--danger', '#cf222e');
    const grid = cssVar('--grid', 'rgba(128,128,128,0.2)');
    const axis = { stroke: muted, grid: { stroke: grid, width: 1 }, ticks: { stroke: grid, width: 1 } };

    const opts: uPlot.Options = {
      width: el.clientWidth,
      height: 260,
      legend: { show: true },
      cursor: { drag: { x: false, y: false } },
      scales: { x: { time: true } },
      axes: [axis, { ...axis, label: 'L/100 km', size: 56 }],
      series: [
        {},
        {
          label: 'L/100 km',
          stroke: accent,
          width: 2,
          points: { show: true, size: 7, fill: accent },
          value: (_u, v) => (v == null ? '–' : v.toFixed(2)),
        },
        {
          label: 'Usual',
          stroke: muted,
          width: 1.5,
          dash: [6, 6],
          points: { show: false },
          value: (_u, v) => (v == null ? '–' : v.toFixed(2)),
        },
        {
          label: 'Flagged',
          stroke: danger,
          width: 0,
          paths: () => null,
          points: { show: true, size: 12, fill: danger, stroke: danger },
          value: (_u, v) => (v == null ? '–' : v.toFixed(2)),
        },
      ],
    };
    const plot = new uPlot(opts, [xs, ys, usual, hot], el);
    const ro = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height: 260 }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      plot.destroy();
    };
  }, [segments, flagged]);

  if (segments.length === 0) {
    return <p class="hint">The chart appears once two full tanks are logged.</p>;
  }
  return <div ref={box} class="chart" aria-label="Fuel consumption per tank, L/100 km" />;
}
