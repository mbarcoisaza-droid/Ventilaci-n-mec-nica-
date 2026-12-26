import { useState } from 'react';
import { Evolution, Patient } from './model';
import { addAddendum, previousOf, sorted } from './logic';
import { evolutionSections } from './text';
import { fmtDate, fmtDateTime } from './util';
import { Area, Diff, DocView, L, usePatientEdit } from './ui';

const name = (e: Evolution) => `${fmtDate(e.date)} ${e.shift === 'DIA' ? 'día' : 'noche'}`;

export function HistoryTab({ p }: { p: Patient }) {
  const list = sorted(p).reverse();
  const [id, setId] = useState(list[0]?.id);
  const [mode, setMode] = useState<'doc' | 'cmp' | 'log'>('doc');
  const e = list.find((x) => x.id === id) ?? list[0];
  const [other, setOther] = useState('');
  const edit = usePatientEdit(p.id);
  const [note, setNote] = useState('');
  if (!e) return <section className="card"><p className="muted">Aún no hay evoluciones.</p></section>;
  const cmp = list.find((x) => x.id === other && x.id !== e.id) ?? previousOf(p, e) ?? list.find((x) => x.id !== e.id);
  return (
    <>
      <div className="row no-print">
        <L label="Evolución"><select value={e.id} onChange={(x) => { setId(x.target.value); setNote(''); }}>{list.map((x) => <option key={x.id} value={x.id}>{name(x)}{x.status === 'borrador' ? ' (borrador)' : ''}</option>)}</select></L>
        <div className="seg" role="group" aria-label="Vista">
          <button aria-pressed={mode === 'doc'} onClick={() => setMode('doc')}>Documento</button>
          <button aria-pressed={mode === 'cmp'} disabled={!cmp} onClick={() => setMode('cmp')}>Comparar</button>
          <button aria-pressed={mode === 'log'} onClick={() => setMode('log')}>Cambios</button>
        </div>
      </div>
      {mode === 'doc' && (
        <section className="card">
          {e.status === 'final' ? <p className="muted">✓ Finalizada {fmtDateTime(e.finalizedAt)} por {e.finalizedBy}</p> : <p className="note">Borrador sin finalizar.</p>}
          <DocView p={p} e={e} />
          {e.status === 'final' && (
            <form className="addrow no-print" onSubmit={(x) => { x.preventDefault(); if (note.trim()) edit((q, by, now) => addAddendum(q, e.id, note.trim(), by, now)); setNote(''); }}>
              <L label="Nota aclaratoria"><Area value={note} onChange={setNote} /></L><button disabled={!note.trim()}>Agregar nota</button>
            </form>
          )}
        </section>
      )}
      {mode === 'cmp' && cmp && (
        <section className="card">
          <L label="Comparar con"><select value={cmp.id} onChange={(x) => setOther(x.target.value)}>{list.filter((x) => x.id !== e.id).map((x) => <option key={x.id} value={x.id}>{name(x)}</option>)}</select></L>
          <p className="muted">De {name(cmp)} a {name(e)}: <del>quitado</del> <ins>agregado</ins></p>
          <Compare p={p} a={cmp} b={e} />
        </section>
      )}
      {mode === 'log' && (
        <section className="card">
          <h2>Registro de cambios del paciente</h2>
          <div className="scroll"><table>
            <thead><tr><th>Fecha y hora</th><th>Quién</th><th>Qué</th><th>Antes</th><th>Después</th></tr></thead>
            <tbody>{[...p.log].reverse().map((l, i) => <tr key={i}><td>{fmtDateTime(l.at)}</td><td>{l.by}</td><td>{l.action} · {l.what}</td><td>{l.from}</td><td>{l.to}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </>
  );
}

function Compare({ p, a, b }: { p: Patient; a: Evolution; b: Evolution }) {
  const A = evolutionSections(p, a), B = evolutionSections(p, b);
  const ids = [...new Set([...B, ...A].map((s) => s.id))].filter((i) => i !== 'encabezado');
  const get = (l: typeof A, i: string) => l.find((s) => s.id === i)?.text ?? '';
  const changed = ids.filter((i) => get(A, i) !== get(B, i));
  if (!changed.length) return <p>Sin diferencias.</p>;
  return <div className="doc">{changed.map((i) => <section key={i}><pre><Diff a={get(A, i)} b={get(B, i)} /></pre></section>)}</div>;
}
