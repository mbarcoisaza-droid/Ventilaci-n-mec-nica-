import { useId, useRef, useState } from 'react';
import { FIELD, Patient } from './model';
import { TrendPoint, trendOf } from './logic';
import { rangeOf } from './checks';
import { fmtDate, fmtDateTime, show } from './util';
import { useApp } from './ui';

const KEYS = ['hb', 'leu', 'plaq', 'pcr', 'na', 'k', 'cr', 'bun', 'temp', 'bal', 'fio2', 'peep', 'fc', 'tam', 'fr', 'sat', 'lactato', 'ph', 'pco2'];
const when = (at: string) => (at.length > 10 ? fmtDateTime(at) : fmtDate(at));

export function TrendsTab({ p }: { p: Patient }) {
  const { data } = useApp();
  const [table, setTable] = useState(false);
  const drains = [...new Map([...p.series.filter((s) => s.key.startsWith('dren:')).map((s) => s.key), ...p.evolutions.flatMap((e) => e.drains.map((d) => `dren:${d.name}`))].map((k) => [k.toLowerCase(), k])).values()];
  const all = [...KEYS, ...drains].map((k) => ({ k, pts: trendOf(p, k) })).filter((x) => x.pts.length);
  if (!all.length) return <section className="card"><p className="muted">Las tendencias aparecen al registrar valores.</p></section>;
  return (
    <>
      <div className="seg" role="group" aria-label="Vista"><button aria-pressed={!table} onClick={() => setTable(false)}>Gráficas</button><button aria-pressed={table} onClick={() => setTable(true)}>Tabla</button></div>
      <div className="charts">
        {all.map(({ k, pts }) => {
          const title = k.startsWith('dren:') ? `Dren ${k.slice(5)}` : FIELD[k].label.replace(/ \(.*\)/, '');
          const unit = k.startsWith('dren:') ? 'cc' : FIELD[k].unit ?? '';
          const f = (v: number) => (k.startsWith('dren:') ? String(v) : show(k, String(v)));
          const last = pts.at(-1)!;
          return (
            <section className="card chart" key={k}>
              <div className="row between"><h3>{title}</h3><span><b>{f(last.value)}</b> <span className="muted">{unit}</span></span></div>
              {table ? <table><tbody>{[...pts].reverse().map((x, i) => <tr key={i}><td>{when(x.at)}</td><td className="num">{f(x.value)}</td><td className="muted">{x.source}</td></tr>)}</tbody></table>
                : <Line pts={pts} f={f} range={k.startsWith('dren:') ? undefined : rangeOf(k, data.settings.ranges)} title={title} />}
            </section>
          );
        })}
      </div>
    </>
  );
}

const W = 320, H = 130, ML = 46, MR = 12, MT = 10, MB = 22;
const time = (at: string) => Date.parse((at.length > 10 ? at : at + 'T08:00') + ':00Z');

/** Una serie con banda de referencia, cursor por punto más cercano y navegación con flechas. */
function Line({ pts, f, range, title }: { pts: TrendPoint[]; f: (v: number) => string; range?: [number, number]; title: string }) {
  const [i, setI] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const clip = useId();
  const xs = pts.map((p) => time(p.at)), ys = pts.map((p) => p.value);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.05 || 1;
  lo -= pad; hi += pad;
  const x0 = xs[0], x1 = xs.at(-1)!;
  const X = (t: number) => (x1 === x0 ? (ML + W - MR) / 2 : ML + ((t - x0) / (x1 - x0)) * (W - ML - MR));
  const Y = (v: number) => MT + ((hi - v) / (hi - lo)) * (H - MT - MB);
  const d = (v: number) => f(+v.toFixed(hi - lo < 1 ? 2 : hi - lo < 10 ? 1 : 0));
  const move = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setI(xs.reduce((b, t, k) => (Math.abs(X(t) - px) < Math.abs(X(xs[b]) - px) ? k : b), 0));
  };
  const cur = i === null ? null : pts[i];
  return (
    <div className="plot">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`${title}: ${pts.length} lecturas, última ${f(ys.at(-1)!)}`}
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setI(null)} onBlur={() => setI(null)}
        onKeyDown={(e) => { const s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (s) { e.preventDefault(); setI((k) => Math.min(pts.length - 1, Math.max(0, (k ?? (s > 0 ? -1 : pts.length)) + s))); } }}>
        <clipPath id={clip}><rect x={ML} y={MT} width={W - ML - MR} height={H - MT - MB} /></clipPath>
        {range && <rect className="band" clipPath={`url(#${clip})`} x={ML} width={W - ML - MR} y={Y(range[1])} height={Y(range[0]) - Y(range[1])} />}
        {[lo + pad, hi - pad].filter((v, k, a) => k === 0 || Math.abs(v - a[0]) > 1e-9).map((v) => <g key={v}><line className="gridl" x1={ML} x2={W - MR} y1={Y(v)} y2={Y(v)} /><text x={ML - 6} y={Y(v) + 4} textAnchor="end">{d(v)}</text></g>)}
        <text x={x1 === x0 ? X(x0) : ML} y={H - 6} textAnchor={x1 === x0 ? 'middle' : 'start'}>{fmtDate(pts[0].at).slice(0, 5)}</text>
        {x1 !== x0 && <text x={W - MR} y={H - 6} textAnchor="end">{fmtDate(pts.at(-1)!.at).slice(0, 5)}</text>}
        {cur && <line className="cross" x1={X(xs[i!])} x2={X(xs[i!])} y1={MT} y2={H - MB} />}
        <polyline className="serie" points={pts.map((p, k) => `${X(xs[k])},${Y(p.value)}`).join(' ')} />
        {pts.map((p, k) => <circle key={k} className="dot" cx={X(xs[k])} cy={Y(p.value)} r={k === i ? 5.5 : 4} />)}
      </svg>
      <p className="read" aria-live="polite">{cur ? <><b>{f(cur.value)}</b> · {when(cur.at)} · {cur.source}</> : range ? <span className="muted">Referencia: {f(range[0])}–{f(range[1])}</span> : ' '}</p>
    </div>
  );
}
