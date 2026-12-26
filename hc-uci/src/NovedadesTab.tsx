import { useMemo, useState } from 'react';
import { Abx, Dx, FIELD, NovKind, Novedad, Patient, SectionId, sectionTitle, uid } from './model';
import { commitIntegration, draftOf, dxNumbers, integrate, lastEvolution, pendingOf, TEXT_SECTIONS } from './logic';
import { fmtDate, fmtDateTime, nowLocal, show } from './util';
import { Area, Diff, FieldInput, L, Modal, useApp, usePatientEdit } from './ui';
import { NewEvolution } from './EvolutionTab';
import type { Tab } from './PatientView';

interface Tpl { id: string; title: string; kind: NovKind; fields?: string[] }
const TPL: Tpl[] = [
  { id: 'signos', title: 'Signos vitales', kind: 'valores', fields: ['fc', 'tas', 'tad', 'tam', 'fr', 'sat', 'temp', 'dolor', 'vaso'] },
  { id: 'vent', title: 'Ventilación', kind: 'valores', fields: ['modo', 'fr', 'sat', 'fio2', 'peep', 'ps', 'vt', 'via'] },
  { id: 'labs', title: 'Laboratorios', kind: 'valores', fields: ['hb', 'hto', 'plaq', 'leu', 'neu', 'lin', 'pcr', 'na', 'cl', 'k', 'bun', 'cr', 'gluco'] },
  { id: 'gases', title: 'Gases arteriales', kind: 'valores', fields: ['ph', 'pco2', 'pao2', 'hco3', 'lactato', 'fio2'] },
  { id: 'balance', title: 'Balance y drenes', kind: 'valores', fields: ['diuresis', 'bal', 'balAc', 'oral', 'enteral', 'enteralMl'] },
  { id: 'cultivo', title: 'Cultivo', kind: 'cultivo' },
  { id: 'abx', title: 'Antibiótico', kind: 'abx' },
  { id: 'dx', title: 'Diagnóstico', kind: 'dx' },
  { id: 'evento', title: 'Procedimiento, imagen o interconsulta', kind: 'evento' },
  { id: 'pendiente', title: 'Pendiente', kind: 'pendiente' },
  { id: 'texto', title: 'Texto libre', kind: 'texto' },
];

const refs = (p: Patient) => { const e = draftOf(p) ?? lastEvolution(p); return { dx: e?.dx ?? [], abx: e?.abx ?? [], drains: e?.drains ?? [] }; };

function summary(n: Novedad, dx: Dx[], abx: Abx[]): string {
  const d = n.data;
  switch (n.kind) {
    case 'valores': return Object.entries(d).filter(([, v]) => v).map(([k, v]) => `${FIELD[k].label.replace(/ \(.*\)/, '')} ${show(k, v)}`).join(' · ');
    case 'cultivo': return `${fmtDate(d.date)} ${d.sample}: ${[d.result, d.germ, d.sens].filter(Boolean).join(' - ')}`;
    case 'abx': return `${{ iniciar: 'Iniciar', suspender: 'Suspender', completar: 'Completar' }[d.action]} ${d.name || abx.find((a) => a.id === d.target)?.name || ''} ${d.dose ?? ''} (${fmtDate(d.date)})`;
    case 'dx': return `${{ agregar: 'Agregar', modificar: 'Modificar', resolver: 'Resuelto' }[d.action]}: ${d.action === 'resolver' ? d.name || dx.find((x) => x.id === d.target)?.text || '' : d.text}`;
    case 'dren': return `Dren ${d.name}: ${d.cc} cc`;
    case 'evento': return `${d.kind} ${fmtDate(d.date)}: ${d.text}`;
    case 'texto': return `${sectionTitle(d.section)}: ${d.text}`;
    default: return d.text;
  }
}

/** Registro con formularios y novedades sin integrar, para quien no dicta. */
export function NovedadesTab({ p, go }: { p: Patient; go: (t: Tab) => void }) {
  const [form, setForm] = useState<{ tpl: Tpl; nov?: Novedad } | null>(null);
  const [menu, setMenu] = useState(false);
  const [preview, setPreview] = useState(false);
  const [create, setCreate] = useState(false);
  const edit = usePatientEdit(p.id);
  const pend = pendingOf(p);
  const done = p.novedades.filter((n) => n.status !== 'pendiente').sort((a, b) => b.at.localeCompare(a.at));
  const { dx, abx } = refs(p);
  const draft = draftOf(p);
  const openEdit = (n: Novedad) => {
    const tpl = TPL.find((t) => t.title === n.title) ?? TPL.find((t) => t.kind === n.kind);
    setForm({ tpl: tpl ?? { id: 'dren', title: 'Dren', kind: 'dren' }, nov: n });
  };
  const discard = (n: Novedad) => edit((q, by, now) => ({
    ...q,
    novedades: q.novedades.map((x) => (x.id === n.id ? { ...x, status: 'descartada', doneAt: now, doneBy: by } : x)),
    log: [...q.log, { at: now, by, action: 'Descartó novedad', what: `${n.title}: ${summary(n, dx, abx)}` }],
  }));
  const restore = (n: Novedad) => edit((q) => ({ ...q, novedades: q.novedades.map((x) => (x.id === n.id ? { ...x, status: 'pendiente', doneAt: undefined, doneBy: undefined } : x)) }));

  return (
    <>
      <div className="row">
        <button onClick={() => setMenu(true)}>Agregar con formulario</button>
        <button className={pend.length ? 'primary' : ''} hidden={!pend.length} onClick={() => (draft ? setPreview(true) : setCreate(true))}>Integrar a la HC{pend.length > 0 && ` (${pend.length})`}</button>
      </div>
      {pend.length > 0 && <section className="card">
        <h2>Sin integrar</h2>
        <ul className="novs">
          {pend.map((n) => (
            <li key={n.id}>
              <div><b>{n.title}</b> <span className="muted">{fmtDateTime(n.at)} · {n.by}</span><p>{summary(n, dx, abx)}</p></div>
              <div className="row tight"><button className="small" onClick={() => openEdit(n)}>Editar</button><button className="small" onClick={() => discard(n)}>Descartar</button></div>
            </li>
          ))}
        </ul>
      </section>}
      {done.length > 0 && (
        <details className="card">
          <summary>Integradas y descartadas ({done.length})</summary>
          <ul className="novs">
            {done.map((n) => (
              <li key={n.id}>
                <div><b>{n.title}</b> <span className="muted">{fmtDateTime(n.at)} · {n.by}</span><p>{summary(n, dx, abx)}</p><small className="muted">{n.status === 'integrada' ? '✓ Integrada' : '✕ Descartada'} {fmtDateTime(n.doneAt)} · {n.doneBy}</small></div>
                {n.status === 'descartada' && <button className="small" onClick={() => restore(n)}>Recuperar</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {menu && (
        <Modal title="Agregar novedad" onClose={() => setMenu(false)}>
          <div className="menu">{TPL.map((t) => <button key={t.id} onClick={() => { setMenu(false); setForm({ tpl: t }); }}>{t.title}</button>)}</div>
        </Modal>
      )}
      {form && <NovForm p={p} tpl={form.tpl} nov={form.nov} onClose={() => setForm(null)} />}
      {create && <NewEvolution p={p} onClose={() => setCreate(false)} onDone={() => { setCreate(false); setPreview(true); }} />}
      {preview && draft && <Preview p={p} onClose={() => setPreview(false)} onDone={() => { setPreview(false); go('HC de hoy'); }} />}
    </>
  );
}

function NovForm({ p, tpl, nov, onClose }: { p: Patient; tpl: Tpl; nov?: Novedad; onClose: () => void }) {
  const { toast, by } = useApp();
  const edit = usePatientEdit(p.id);
  const { dx, abx, drains } = refs(p);
  const [at, setAt] = useState(nov?.at ?? nowLocal());
  const day = at.slice(0, 10);
  const [d, setD] = useState<Record<string, string>>(nov?.data ?? ({
    abx: { action: 'iniciar', date: day }, dx: { action: 'agregar' }, cultivo: { date: day }, evento: { kind: 'Procedimiento', date: day }, texto: { section: 'analisis' },
  } as Partial<Record<NovKind, Record<string, string>>>)[tpl.kind] ?? {});
  const [dr, setDr] = useState<{ name: string; cc: string }[]>(() => drains.map((x) => ({ name: x.name, cc: '' })));
  const [err, setErr] = useState('');
  const set = (k: string) => (v: string) => setD((o) => ({ ...o, [k]: v }));
  const inp = (k: string) => ({ value: d[k] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set(k)(e.target.value) });
  const act = abx.filter((a) => a.status === 'activo' || a.id === d.target);
  const nums = dxNumbers(dx);
  // al corregir una novedad partida se conservan los campos que no están en la plantilla
  const fields = tpl.kind === 'valores' ? [...new Set([...(tpl.fields ?? []), ...Object.keys(nov?.data ?? {})])] : [];
  const showDrains = tpl.id === 'balance' && !nov;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const items: { kind: NovKind; title: string; data: Record<string, string> }[] = [];
    if (tpl.kind === 'valores') {
      if (Object.keys(clean).length) items.push({ kind: 'valores', title: nov?.title ?? tpl.title, data: clean });
      if (showDrains) for (const x of dr) if (x.name.trim() && x.cc.trim()) items.push({ kind: 'dren', title: 'Dren', data: { name: x.name.trim(), cc: x.cc.trim() } });
    } else {
      // se guarda el nombre para que la novedad siga siendo legible aunque cambie la lista
      if (clean.action !== 'agregar' && tpl.kind === 'dx') clean.name = dx.find((x) => x.id === clean.target)?.text ?? clean.name ?? '';
      if (clean.action !== 'iniciar' && tpl.kind === 'abx' && clean.target) clean.name = abx.find((x) => x.id === clean.target)?.name ?? clean.name ?? '';
      if (clean.action === 'agregar') delete clean.target; else delete clean.parent;
      if (clean.action === 'iniciar') delete clean.target;
      if (clean.action === 'resolver') delete clean.text;
      items.push({ kind: tpl.kind, title: nov?.title ?? tpl.title, data: clean });
    }
    if (!items.length) return setErr('Escriba al menos un dato.');
    edit((q) => ({
      ...q,
      novedades: nov ? q.novedades.map((x) => (x.id === nov.id ? { ...x, data: items[0].data, at } : x)) : [...q.novedades, ...items.map((x) => ({ ...x, id: uid(), at, by, status: 'pendiente' as const }))],
    }));
    toast(nov ? 'Novedad corregida' : 'Novedad agregada, pendiente de integrar');
    onClose();
  };

  return (
    <Modal title={nov ? `Editar: ${nov.title}` : tpl.title} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        {tpl.kind === 'valores' && <div className="grid2">{fields.map((k) => <L key={k} label={<>{FIELD[k].label}{FIELD[k].unit && <i> {FIELD[k].unit}</i>}</>}><FieldInput f={FIELD[k]} value={d[k] ?? ''} onChange={set(k)} /></L>)}</div>}
        {showDrains && (
          <fieldset><legend>Drenes</legend>
            {dr.map((x, i) => (
              <div className="grid2" key={i}>
                <L label="Dren"><input value={x.name} onChange={(e) => setDr(dr.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} /></L>
                <L label="Volumen, cc"><input inputMode="decimal" value={x.cc} onChange={(e) => setDr(dr.map((y, j) => (j === i ? { ...y, cc: e.target.value } : y)))} /></L>
              </div>
            ))}
            <button type="button" className="small" onClick={() => setDr([...dr, { name: '', cc: '' }])}>+ Dren</button>
          </fieldset>
        )}
        {tpl.kind === 'dren' && <div className="grid2"><L label="Dren"><input required {...inp('name')} /></L><L label="Volumen, cc"><input required inputMode="decimal" {...inp('cc')} /></L></div>}
        {tpl.kind === 'cultivo' && <>
          <L label="Fecha de la muestra"><input type="date" required {...inp('date')} /></L>
          <L label="Muestra"><input required list="muestras" {...inp('sample')} /></L>
          <datalist id="muestras">{['Hemocultivos 1 y 2', 'Cultivo secreción orotraqueal', 'Urocultivo', 'Lavado broncoalveolar', 'Líquido peritoneal', 'Punta de catéter'].map((x) => <option key={x} value={x} />)}</datalist>
          <L label="Resultado"><input required list="resultados" {...inp('result')} /></L>
          <datalist id="resultados"><option value="Negativo" /><option value="Positivo" /><option value="En proceso" /></datalist>
          <L label="Germen (si son varios, separados por coma)"><input {...inp('germ')} /></L>
          <L label="Sensibilidad"><input {...inp('sens')} /></L>
        </>}
        {tpl.kind === 'abx' && <>
          <L label="Acción"><select {...inp('action')}><option value="iniciar">Iniciar</option><option value="suspender">Suspender</option><option value="completar">Completar</option></select></L>
          {d.action === 'iniciar' ? <><L label="Antibiótico"><input required {...inp('name')} /></L><L label="Dosis"><input {...inp('dose')} /></L></> : (
            <>
              <L label="Antibiótico activo" hint={act.length ? undefined : 'No hay antibióticos activos en la evolución.'}><select required {...inp('target')}><option value="">Seleccione…</option>{act.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></L>
            </>
          )}
          <L label="Fecha"><input type="date" required {...inp('date')} /></L>
        </>}
        {tpl.kind === 'dx' && <>
          <L label="Acción"><select {...inp('action')}><option value="agregar">Agregar</option><option value="modificar">Modificar</option><option value="resolver">Marcar resuelto</option></select></L>
          {d.action === 'agregar' ? <L label="Ubicación"><select {...inp('parent')}><option value="">Diagnóstico principal nuevo</option>{dx.map((x, i) => x.level === 0 && <option key={x.id} value={x.id}>Dentro de {nums[i]}. {x.text}</option>)}</select></L>
            : <L label="Diagnóstico"><select required value={d.target ?? ''} onChange={(e) => setD({ ...d, target: e.target.value, text: dx.find((x) => x.id === e.target.value)?.text ?? '' })}><option value="">Seleccione…</option>{dx.map((x, i) => <option key={x.id} value={x.id}>{nums[i]} {x.text}</option>)}</select></L>}
          {d.action !== 'resolver' && <L label="Texto"><input required {...inp('text')} /></L>}
        </>}
        {tpl.kind === 'evento' && <>
          <div className="grid2"><L label="Tipo"><select {...inp('kind')}><option>Procedimiento</option><option>Imagen</option><option>Interconsulta</option></select></L><L label="Fecha"><input type="date" required {...inp('date')} /></L></div>
          <L label="Descripción"><input required {...inp('text')} /></L>
        </>}
        {tpl.kind === 'pendiente' && <L label="Pendiente"><input required {...inp('text')} /></L>}
        {tpl.kind === 'texto' && <>
          <L label="Sección de destino"><select {...inp('section')}>{TEXT_SECTIONS.map((s: SectionId) => <option key={s} value={s}>{sectionTitle(s)}</option>)}</select></L>
          <L label="Texto"><Area rows={4} value={d.text ?? ''} onChange={set('text')} /></L>
        </>}
        <div className="grid2">
          <L label="Fecha y hora"><input type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} /></L>
          <L label="Autor"><input value={nov?.by ?? by} disabled /></L>
        </div>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary" disabled={tpl.kind === 'texto' && !d.text?.trim()}>{nov ? 'Guardar corrección' : 'Agregar'}</button>
      </form>
    </Modal>
  );
}

function Preview({ p, onClose, onDone }: { p: Patient; onClose: () => void; onDone: () => void }) {
  const edit = usePatientEdit(p.id);
  const { toast } = useApp();
  const evo = draftOf(p)!;
  const novs = useMemo(() => pendingOf(p), [p]);
  // lo registrado en otro día empieza sin aceptar: no debe pasar por dato de hoy sin que alguien lo decida
  const [ex, setEx] = useState(() => new Set(integrate(evo, novs).changes.filter((c) => c.warning).map((c) => c.id)));
  const [edits, setEdits] = useState<Record<string, string>>({});
  const { changes } = integrate(evo, novs, { excluded: ex, edits });
  const n = changes.filter((c) => !ex.has(c.id)).length;
  const toggle = (id: string) => setEx((s) => { const x = new Set(s); if (!x.delete(id)) x.add(id); return x; });
  return (
    <Modal wide title={`Integrar a la evolución ${fmtDate(evo.date)}`} onClose={onClose} actions={
      <button className="primary big" disabled={!n} onClick={() => { edit((q, by, now) => commitIntegration(q, evo.id, ex, edits, by, now)); toast(`${n} ${n === 1 ? 'cambio integrado' : 'cambios integrados'} a la HC`); onDone(); }}>Integrar {n} de {changes.length}</button>
    }>
      <p className="muted">Lo que quede sin marcar sigue pendiente.</p>
      <ul className="changes">
        {changes.map((c) => (
          <li key={c.id} className={ex.has(c.id) ? 'off' : ''}>
            <label className="check"><input type="checkbox" checked={!ex.has(c.id)} onChange={() => toggle(c.id)} /><span><b>{c.label}</b> <span className="muted">{sectionTitle(c.section)} · {fmtDateTime(c.nov.at)} · {c.nov.by}</span></span></label>
            {c.warning && <p className="note">{c.warning}</p>}
            {c.trendOnly && <p className="note">Hay una lectura más reciente en la HC: este valor solo irá a Tendencias.</p>}
            <p className="after">{c.nov.kind === 'valores' ? <>{c.before && <><del>{c.before}</del> → </>}<ins>{c.after}</ins></> : <Diff a={c.before} b={c.after} />}</p>
            {c.edit !== undefined && !ex.has(c.id) && (
              <details><summary>Corregir</summary>{c.nov.kind === 'texto' ? <Area aria-label={`Corregir ${c.label}`} value={edits[c.id] ?? c.edit} onChange={(v) => setEdits({ ...edits, [c.id]: v })} /> : <input aria-label={`Corregir ${c.label}`} value={edits[c.id] ?? c.edit} onChange={(e) => setEdits({ ...edits, [c.id]: e.target.value })} />}</details>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
