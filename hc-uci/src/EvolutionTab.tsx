import { useMemo, useState } from 'react';
import { AbxStatus, Evolution, Field, FIELD, fieldsOf, Patient, SECTIONS, SectionId, Shift, signature, uid } from './model';
import { createEvolution, deleteDraft, draftOf, dxNumbers, editEvolution, finalize, lastEvolution, parseDx, previousOf, setDrain, setValue, sorted, value } from './logic';
import { check, rangeOf } from './checks';
import { dayDiff, fmtDate, fmtDateTime, num, show, today } from './util';
import { Area, DocView, FieldInput, L, MarkTag, Modal, useApp, usePatientEdit } from './ui';
import type { Tab } from './PatientView';

export function NewEvolution({ p, onClose, onDone }: { p: Patient; onClose: () => void; onDone: () => void }) {
  const edit = usePatientEdit(p.id);
  const h = new Date().getHours();
  const [date, setDate] = useState(today());
  const [shift, setShift] = useState<Shift>(h >= 7 && h < 19 ? 'DIA' : 'NOCHE');
  const [err, setErr] = useState('');
  const last = lastEvolution(p);
  return (
    <Modal title="Nueva evolución" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        let ev: Evolution;
        try { ev = createEvolution(p, date, shift, '', ''); } catch (x) { return setErr((x as Error).message); }
        edit((q, by, now) => ({ ...q, evolutions: [...q.evolutions, { ...ev, createdAt: now, createdBy: by }], log: [...q.log, { at: now, by, evo: ev.id, action: 'Creó', what: `Evolución ${shift} ${fmtDate(date)}` }] }));
        onDone();
      }}>
        <div className="grid2">
          <L label="Fecha"><input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></L>
          <L label="Turno"><select value={shift} onChange={(e) => setShift(e.target.value as Shift)}><option value="DIA">Día</option><option value="NOCHE">Noche</option></select></L>
        </div>
        {last ? <p className="muted">Parte de la evolución anterior. Signos, laboratorios, balances y subjetivo quedan en blanco; el examen y el plan, por confirmar.</p> : <p className="muted">Es la primera evolución: empieza en blanco.</p>}
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary">Crear evolución</button>
      </form>
    </Modal>
  );
}

export function EvolutionTab({ p, go }: { p: Patient; go: (t: Tab) => void }) {
  const [dlg, setDlg] = useState(false);
  const e = draftOf(p);
  const done = sorted(p).filter((x) => x.date === today()).at(-1);
  if (e) return <Editor key={e.id} p={p} e={e} go={go} />;
  return (
    <>
      <section className="card">
        <h2>{done ? 'La evolución de hoy está finalizada' : 'Aún no hay evolución de hoy'}</h2>
        <button className={done ? '' : 'primary big'} onClick={() => setDlg(true)}>Nueva evolución</button>
      </section>
      {done && <section className="card"><DocView p={p} e={done} /></section>}
      {dlg && <NewEvolution p={p} onClose={() => setDlg(false)} onDone={() => setDlg(false)} />}
    </>
  );
}

function Editor({ p, e, go }: { p: Patient; e: Evolution; go: (t: Tab) => void }) {
  const { data, toast } = useApp();
  const edit = usePatientEdit(p.id);
  const [dlg, setDlg] = useState<'' | 'doc' | 'fin'>('');
  const alerts = useMemo(() => check(p, e, data.settings.ranges), [p, e, data.settings.ranges]);
  const prev = previousOf(p, e);
  const patch = (what: string, fn: (x: Evolution) => Partial<Evolution>, from = '', to = '') => edit((q, by, now) => editEvolution(q, e.id, (x) => ({ ...x, ...fn(x) }), { at: now, by, action: 'Editó', what, from, to }));
  const confirmKeys = (keys: string[]) => patch(`Confirmó ${keys.map((k) => FIELD[k].label).join(', ')}`, (x) => ({ unconfirmed: x.unconfirmed.filter((k) => !keys.includes(k)) }));
  const jump = (s: string) => { if (s === 'novedades') return go('Dictar'); const el = document.getElementById('s-' + s); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); el?.focus({ preventScroll: true }); };

  const row = (f: Field) => {
    const v = e.values[f.key] ?? '';
    const auto = !v.trim() && value(e, f.key);
    const un = e.unconfirmed.includes(f.key) && !!v.trim();
    const n = num(f.key, value(e, f.key)), r = rangeOf(f.key, data.settings.ranges);
    const old = prev && f.carry === 'blank' ? show(f.key, value(prev, f.key)) : '';
    const normal = data.settings.normals[f.key] ?? f.normal;
    return (
      <div key={f.key} className={`frow ${f.type === 'area' || f.type === 'text' ? 'full' : ''} ${un ? 'un' : ''}`}>
        <div className="flabel"><span>{f.label}{f.unit && <i> {f.unit}</i>}</span>
          {n !== null && r && n > r[1] && <span className="flag">↑ alto</span>}
          {n !== null && r && n < r[0] && <span className="flag">↓ bajo</span>}
        </div>
        <FieldInput f={f} value={v} describedBy={`h-${f.key}`} onChange={(x) => edit((q, by, now) => setValue(q, e.id, f.key, x, by, now))} />
        <div className="fhint" id={`h-${f.key}`}>
          {auto && <span>Calculada: {auto}</span>}
          {old && <span className="prev">{fmtDate(prev!.date).slice(0, 5)}: {old}</span>}
          <MarkTag m={e.marks[f.key]} />
          {un && <><span className="flag">Sin confirmar</span><button className="small" onClick={() => confirmKeys([f.key])}>Confirmar</button></>}
          {normal && !v.trim() && <button className="small" onClick={() => edit((q, by, now) => setValue(q, e.id, f.key, normal, by, now))}>Examen normal</button>}
        </div>
      </div>
    );
  };

  const secBody = (id: SectionId) => (
    <>
      <div className="frows">{fieldsOf(id).map(row)}</div>
      {id === 'resp' && value(e, 'pafi') && <p className="muted">PaO2/FiO2 calculada: {value(e, 'pafi')}</p>}
      {id === 'gastro' && <Drains p={p} e={e} patch={patch} />}
      {id === 'infeccioso' && <><MicroList e={e} patch={patch} /><AbxList e={e} patch={patch} /></>}
      {id === 'analisis' && <><Events e={e} patch={patch} /><Todos e={e} patch={patch} /></>}
    </>
  );

  return (
    <div className="evo">
      <aside className="alerts card">
        <h2>{e.shift === 'DIA' ? 'Día' : 'Noche'} · {fmtDate(e.date)}</h2>
        <div className="stack">
          <button onClick={() => setDlg('doc')}>Ver y copiar documento</button>
          <button className="primary" onClick={() => setDlg('fin')}>Finalizar</button>
        </div>
        <AlertList alerts={alerts} jump={jump} />
        <button className="link danger" onClick={() => { if (confirm('¿Eliminar este borrador? Lo digitado se pierde y las novedades integradas vuelven a quedar pendientes.')) edit((q, by, now) => deleteDraft(q, e.id, by, now)); }}>Eliminar borrador</button>
      </aside>
      <div className="secs">
        <DxList e={e} patch={patch} />
        {SECTIONS.map((s) => {
          const un = fieldsOf(s.id).map((f) => f.key).filter((k) => e.unconfirmed.includes(k) && e.values[k]?.trim());
          return (
            <section key={s.id} id={'s-' + s.id} tabIndex={-1} className="card">
              <div className="row between"><h2>{s.title}</h2>{un.length > 1 && <button className="small" onClick={() => confirmKeys(un)}>Confirmar {un.length} datos</button>}</div>
              {secBody(s.id)}
            </section>
          );
        })}
        <Signers e={e} patch={patch} />
      </div>
      {dlg === 'doc' && <Modal wide title="Documento" onClose={() => setDlg('')}><DocView p={p} e={e} /></Modal>}
      {dlg === 'fin' && (
        <Modal title="Finalizar evolución" onClose={() => setDlg('')} actions={<><button onClick={() => setDlg('')}>Seguir editando</button><button className="primary" onClick={() => { edit((q, by, now) => finalize(q, e.id, by, now)); toast('Evolución finalizada'); go('Historial'); }}>{alerts.length ? 'Finalizar de todos modos' : 'Finalizar'}</button></>}>
          <p>Una vez finalizada no se modifica; solo admite notas aclaratorias.</p>
          <AlertList alerts={alerts} jump={(s) => { setDlg(''); setTimeout(() => jump(s)); }} />
        </Modal>
      )}
    </div>
  );
}

function AlertList({ alerts, jump }: { alerts: ReturnType<typeof check>; jump: (s: string) => void }) {
  const g = (lv: string) => alerts.filter((a) => a.level === lv);
  if (!alerts.length) return <p className="ok-text">✓ Sin avisos.</p>;
  return (
    <>
      {(['revisar', 'completar'] as const).map((lv) => g(lv).length > 0 && (
        <details key={lv} open={lv === 'revisar' || undefined} className={`alist ${lv}`}>
          <summary>{lv === 'revisar' ? '⚠ Revisar' : '○ Por completar'} ({g(lv).length})</summary>
          <ul>{g(lv).map((a, i) => <li key={i}><button className="link" onClick={() => jump(a.section)}>{a.text}</button></li>)}</ul>
        </details>
      ))}
    </>
  );
}

type Patch = (what: string, fn: (x: Evolution) => Partial<Evolution>, from?: string, to?: string) => void;
const repl = <T extends { id: string }>(l: T[], id: string, c: Partial<T>) => l.map((x) => (x.id === id ? { ...x, ...c } : x));

function DxList({ e, patch }: { e: Evolution; patch: Patch }) {
  const [t, setT] = useState('');
  const nums = dxNumbers(e.dx);
  const move = (i: number, by: number) => patch('Orden de diagnósticos', (x) => { const l = [...x.dx]; const [d] = l.splice(i, 1); l.splice(i + by, 0, d); return { dx: l }; });
  return (
    <section className="card" id="s-dx" tabIndex={-1}>
      <h2>Diagnósticos</h2>
      <ol className="dx">
        {e.dx.map((d, i) => (
          <li key={d.id} className={d.level && nums[i].includes('.') ? 'sub' : ''}>
            <span className="n">{nums[i]}</span>
            <div className="grow">
              <Area rows={1} aria-label={`Diagnóstico ${nums[i]}`} value={d.text} onChange={(v) => patch(`Diagnóstico ${nums[i]}`, (x) => ({ dx: repl(x.dx, d.id, { text: v, mark: undefined }) }), d.text, v)} />
              <MarkTag m={d.mark} />
              <div className="row tight">
                <label className="check"><input type="checkbox" checked={!!d.resolved} onChange={(ev) => patch(`Diagnóstico ${nums[i]} resuelto`, (x) => ({ dx: repl(x.dx, d.id, { resolved: ev.target.checked }) }), d.resolved ? 'sí' : 'no', ev.target.checked ? 'sí' : 'no')} />Resuelto</label>
                <button className="small ghost" disabled={i === 0} aria-label={`Subir ${nums[i]}`} onClick={() => move(i, -1)}>↑</button>
                <button className="small ghost" disabled={i === e.dx.length - 1} aria-label={`Bajar ${nums[i]}`} onClick={() => move(i, 1)}>↓</button>
                <button className="small ghost" disabled={i === 0} onClick={() => patch('Nivel de diagnóstico', (x) => ({ dx: repl(x.dx, d.id, { level: d.level ? 0 : 1 }) }))}>{d.level ? 'Hacer principal' : 'Hacer subnivel'}</button>
                <button className="small ghost" onClick={() => patch(`Quitó diagnóstico ${nums[i]}`, (x) => ({ dx: x.dx.filter((y) => y.id !== d.id) }), d.text)}>Quitar</button>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <form className="addrow" onSubmit={(ev) => { ev.preventDefault(); const n = parseDx(t); if (n.length) patch('Agregó diagnósticos', (x) => ({ dx: [...x.dx, ...n] }), '', n.map((d) => d.text).join(' / ')); setT(''); }}>
        <L label="Agregar diagnósticos (puede pegar la lista numerada completa)"><Area value={t} onChange={setT} rows={1} /></L>
        <button disabled={!t.trim()}>Agregar</button>
      </form>
    </section>
  );
}

function Drains({ p, e, patch }: { p: Patient; e: Evolution; patch: Patch }) {
  const edit = usePatientEdit(p.id);
  const prev = previousOf(p, e);
  const [t, setT] = useState('');
  return (
    <>
      <h3>Drenes</h3>
      {e.drains.map((d) => {
        const old = prev?.drains.find((x) => x.id === d.id)?.cc;
        return (
          <div key={d.id} className="item">
            <span className="grow">{d.name}</span>
            <input className="w" inputMode="decimal" aria-label={`Volumen del dren ${d.name} en cc`} value={d.cc} onChange={(ev) => edit((q, by, now) => setDrain(q, e.id, d.id, ev.target.value, by, now))} /> cc
            {old && <span className="prev">{fmtDate(prev!.date).slice(0, 5)}: {old}</span>}
            <MarkTag m={d.mark} />
            <button className="small ghost" onClick={() => patch('Quitó dren', (x) => ({ drains: x.drains.filter((y) => y.id !== d.id) }), d.name)}>Quitar</button>
          </div>
        );
      })}
      <form className="addrow" onSubmit={(ev) => { ev.preventDefault(); const name = t.trim(); if (name) patch('Agregó dren', (x) => ({ drains: [...x.drains, { id: uid(), name: name.charAt(0).toUpperCase() + name.slice(1), cc: '' }] }), '', name); setT(''); }}>
        <L label="Nombre del dren"><input value={t} onChange={(ev) => setT(ev.target.value)} /></L><button disabled={!t.trim()}>Agregar</button>
      </form>
    </>
  );
}

function MicroList({ e, patch }: { e: Evolution; patch: Patch }) {
  const upd = (id: string, k: 'date' | 'sample' | 'result' | 'germ' | 'sens', label: string, from: string) => (ev: React.ChangeEvent<HTMLInputElement>) => {
    const v = ev.target.value;
    patch(`Microbiología: ${label}`, (x) => ({ micro: repl(x.micro, id, { [k]: v }) }), from, v);
  };
  return (
    <>
      <h3>Microbiología reciente</h3>
      {e.micro.map((m) => (
        <details key={m.id} className="item-d">
          <summary>{fmtDate(m.date)} {m.sample || 'Muestra sin nombre'}: {[m.result, m.germ].filter(Boolean).join(' - ')} <MarkTag m={m.mark} /></summary>
          <div className="grid2">
            <L label="Fecha"><input type="date" value={m.date} onChange={upd(m.id, 'date', 'fecha', m.date)} /></L>
            <L label="Muestra"><input value={m.sample} onChange={upd(m.id, 'sample', 'muestra', m.sample)} /></L>
            <L label="Resultado"><input value={m.result} onChange={upd(m.id, 'result', 'resultado', m.result)} /></L>
            <L label="Germen"><input value={m.germ} onChange={upd(m.id, 'germ', 'germen', m.germ)} /></L>
            <L label="Sensibilidad"><input value={m.sens} onChange={upd(m.id, 'sens', 'sensibilidad', m.sens)} /></L>
          </div>
          <button className="small" onClick={() => patch('Quitó cultivo', (x) => ({ micro: x.micro.filter((y) => y.id !== m.id) }), `${fmtDate(m.date)} ${m.sample}`)}>Quitar</button>
        </details>
      ))}
      <button className="small" onClick={() => patch('Agregó cultivo', (x) => ({ micro: [...x.micro, { id: uid(), date: x.date, sample: '', result: '', germ: '', sens: '' }] }))}>+ Cultivo</button>
    </>
  );
}

function AbxList({ e, patch }: { e: Evolution; patch: Patch }) {
  const upd = (id: string, k: 'name' | 'dose' | 'start' | 'end', label: string, from: string) => (ev: React.ChangeEvent<HTMLInputElement>) => {
    const v = ev.target.value;
    patch(`Antibiótico: ${label}`, (x) => ({ abx: repl(x.abx, id, { [k]: v }) }), from, v);
  };
  return (
    <>
      <h3>Antibióticos</h3>
      {e.abx.map((a) => (
        <details key={a.id} className="item-d">
          <summary>{a.name || 'Sin nombre'} {a.dose} · {a.status}{a.status === 'activo' && a.start ? `, día ${dayDiff(a.start, e.date) + 1}` : a.end && ` ${fmtDate(a.end)}`} <MarkTag m={a.mark} /></summary>
          <div className="grid2">
            <L label="Nombre"><input value={a.name} onChange={upd(a.id, 'name', 'nombre', a.name)} /></L>
            <L label="Dosis"><input value={a.dose} onChange={upd(a.id, 'dose', 'dosis', a.dose)} /></L>
            <L label="Inicio"><input type="date" value={a.start} onChange={upd(a.id, 'start', 'inicio', a.start)} /></L>
            <L label="Estado"><select value={a.status} onChange={(ev) => { const status = ev.target.value as AbxStatus; patch(`Antibiótico ${a.name}: estado`, (x) => ({ abx: repl(x.abx, a.id, { status, end: status === 'activo' ? '' : a.end || x.date }) }), a.status, status); }}><option value="activo">Activo</option><option value="suspendido">Suspendido</option><option value="completado">Completado</option><option value="finalizado">Finalizado</option></select></L>
            {a.status !== 'activo' && <L label="Fin"><input type="date" value={a.end} onChange={upd(a.id, 'end', 'fin', a.end)} /></L>}
          </div>
          <button className="small" onClick={() => patch('Quitó antibiótico', (x) => ({ abx: x.abx.filter((y) => y.id !== a.id) }), a.name)}>Quitar</button>
        </details>
      ))}
      <button className="small" onClick={() => patch('Agregó antibiótico', (x) => ({ abx: [...x.abx, { id: uid(), name: '', dose: '', start: x.date, end: '', status: 'activo' }] }))}>+ Antibiótico</button>
    </>
  );
}

function Events({ e, patch }: { e: Evolution; patch: Patch }) {
  if (!e.events.length) return null;
  return (
    <>
      <h3>Procedimientos, imágenes e interconsultas</h3>
      {e.events.map((x) => (
        <div key={x.id} className="item"><span className="grow">{fmtDate(x.date)} {x.kind}: {x.text}</span><MarkTag m={x.mark} /><button className="small ghost" onClick={() => patch(`Quitó ${x.kind.toLowerCase()}`, (y) => ({ events: y.events.filter((z) => z.id !== x.id) }), x.text)}>Quitar</button></div>
      ))}
    </>
  );
}

function Todos({ e, patch }: { e: Evolution; patch: Patch }) {
  const [t, setT] = useState('');
  return (
    <>
      <h3>Pendientes</h3>
      {e.todos.map((x) => (
        <div key={x.id} className="item">
          <label className="check grow"><input type="checkbox" checked={x.done} onChange={(ev) => patch(`Pendiente «${x.text}»`, (y) => ({ todos: repl(y.todos, x.id, { done: ev.target.checked }) }), x.done ? 'hecho' : 'pendiente', ev.target.checked ? 'hecho' : 'pendiente')} />{x.done ? <s>{x.text}</s> : x.text}</label>
          <MarkTag m={x.mark} />
          <button className="small ghost" onClick={() => patch('Quitó pendiente', (y) => ({ todos: y.todos.filter((z) => z.id !== x.id) }), x.text)}>Quitar</button>
        </div>
      ))}
      <form className="addrow" onSubmit={(ev) => { ev.preventDefault(); const v = t.trim(); if (v) patch('Agregó pendiente', (x) => ({ todos: [...x.todos, { id: uid(), text: v, done: false }] }), '', v); setT(''); }}>
        <L label="Nuevo pendiente"><input value={t} onChange={(ev) => setT(ev.target.value)} /></L><button disabled={!t.trim()}>Agregar</button>
      </form>
    </>
  );
}

function Signers({ e, patch }: { e: Evolution; patch: Patch }) {
  const { data } = useApp();
  const all = [...new Set([...data.professionals.map(signature), ...e.signers])];
  return (
    <section className="card">
      <h2>Firmas</h2>
      <p className="muted">Salen en el documento en el orden en que se marcan.</p>
      {all.map((s) => (
        <label key={s} className="check"><input type="checkbox" checked={e.signers.includes(s)} onChange={() => patch('Firmas', (x) => ({ signers: x.signers.includes(s) ? x.signers.filter((y) => y !== s) : [...x.signers, s] }), '', s)} />{s}</label>
      ))}
      <small className="muted">Creada {fmtDateTime(e.createdAt)} por {e.createdBy}</small>
    </section>
  );
}
