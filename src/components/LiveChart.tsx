import { useEffect, useRef } from 'preact/hooks';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { HISTORY_MS, type HistoryPoint } from '../lib/obd/session';
import { useTheme } from '../lib/theme';

export interface LiveSeries {
  key: keyof Omit<HistoryPoint, 't'>;
  label: string;
  /** CSS variable for the line colour. */
  color: string;
  /** Second y axis on the right, for a different unit. */
  right?: boolean;
  dash?: boolean;
}

function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function toData(history: HistoryPoint[], series: LiveSeries[]): uPlot.AlignedData {
  return [history.map((p) => p.t / 1000), ...series.map((s) => history.map((p) => (p[s.key] ?? null) as number | null))];
}

/** A small live line chart of the last few minutes. */
export function LiveChart({ history, series, label, height = 120 }: { history: HistoryPoint[]; series: LiveSeries[]; label: string; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  const { theme } = useTheme();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const muted = cssVar('--muted', '#9aa6b5');
    const grid = cssVar('--grid', 'rgba(128,128,128,0.2)');
    const font = `12px ${cssVar('--font', 'system-ui')}`;
    const axis = { stroke: muted, font, grid: { stroke: grid, width: 1 }, ticks: { show: false }, size: 40 };
    const hasRight = series.some((s) => s.right);
    const opts: uPlot.Options = {
      width: el.clientWidth || 300,
      height,
      legend: { show: false },
      cursor: { show: false },
      scales: {
        // Always the last 5 minutes, so the line grows from the right as data comes in.
        x: { time: false, range: () => [Date.now() / 1000 - HISTORY_MS / 1000, Date.now() / 1000] },
        ...(hasRight ? { r: {} } : {}),
      },
      axes: [
        {
          ...axis,
          splits: () => {
            const now = Date.now() / 1000;
            return [4, 3, 2, 1, 0].map((m) => now - m * 60);
          },
          values: (_u, ticks) => ticks.map((t, i) => (i === ticks.length - 1 ? 'now' : `−${Math.round((Date.now() / 1000 - t) / 60)} min`)),
        },
        axis,
        ...(hasRight ? [{ ...axis, scale: 'r', side: 1, grid: { show: false } }] : []),
      ],
      series: [
        {},
        ...series.map((s) => ({
          label: s.label,
          stroke: cssVar(s.color, '#5b9dff'),
          width: 2,
          dash: s.dash ? [6, 5] : undefined,
          scale: s.right ? 'r' : 'y',
          points: { show: false },
          spanGaps: true,
        })),
      ],
    };
    const p = new uPlot(opts, toData([], series), el);
    plot.current = p;
    const ro = new ResizeObserver(() => p.setSize({ width: el.clientWidth, height }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      p.destroy();
      plot.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, height, series.map((s) => s.key).join()]);

  useEffect(() => {
    plot.current?.setData(toData(history, series));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history]);

  return (
    <div>
      <div class="legend live-legend">
        <strong>{label}</strong>
        {series.map((s) => (
          <span key={s.key}>
            <i class={s.dash ? 'dash' : undefined} style={s.dash ? { borderTopColor: `var(${s.color})` } : { background: `var(${s.color})` }} />
            {s.label}
          </span>
        ))}
      </div>
      <div ref={box} class="chart" role="img" aria-label={`${label} over the last 5 minutes`} />
    </div>
  );
}
