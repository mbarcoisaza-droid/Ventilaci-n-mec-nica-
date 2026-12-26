import { useEffect, useMemo, useRef, useState } from 'react';
import { Evolution, FIELD, NovKind, Novedad, Patient, SectionId, sectionTitle, uid } from './model';
import { Change, commitIntegration, createEvolution, draftOf, editEvolution, finalize, integrate, isCurrent, nextSlot, pendingOf, TEXT_SECTIONS } from './logic';
import { parseDictation } from './dictado';
import { evolutionSections } from './text';
import { fmtDate, normalizeKey, nowLocal, num, show } from './util';
import { Area, Diff, DocView, Modal, useApp, usePatientEdit } from './ui';
import { installLocalVoice, localVoice, useVoice, voiceSupported } from './voz';
import { NovedadesTab } from './NovedadesTab';
import type { Tab } from './PatientView';

const EXAMPLE = 'Frecuencia cardiaca 85, tensión arterial 130 sobre 60, saturación 97, temperatura 36.5. Hemoglobina 9.8, plaquetas 280 mil, sodio 148, potasio 4. Abdomen blando, no doloroso. Radiografía de tórax sin cambios. Pendiente control de gases.';

export function DictarTab({ p, go }: { p: Patient; go: (t: Tab) => void }) {
  const { by } = useApp();
  const edit = usePatientEdit(p.id);
  const now = nowLocal();
  const draft = draftOf(p);
  const stale = !!draft && !isCurrent(draft, now);
  const [keep, setKeep] = useState('');
  const slot = nextSlot(p, now);
  // sin borrador se trabaja sobre la evolución que se creará al integrar
  const base = useMemo<Evolution | null>(() => draft ?? (slot ? createEvolution(p, slot.date, slot.shift, by, now) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, p.evolutions, slot?.date, slot?.shift]);

  if (draft && stale && keep !== draft.id)
    return (
      <section className="card">
        <h2>Quedó abierta la evolución del {fmtDate(draft.date)}</h2>
        <p>Para dictar los cambios de hoy, ciérrela primero. Quedará en Historial.</p>
        <div className="row">
          <button className="primary big" onClick={() => edit((q, b, t) => finalize(q, draft.id, b, t))}>Cerrarla y empezar la de hoy</button>
          <button className="big" onClick={() => setKeep(draft.id)}>Seguir con la del {fmtDate(draft.date).slice(0, 5)}</button>
        </div>
      </section>
    );
  if (!base)
    return (
      <section className="card">
        <h2>La evolución de este turno ya está finalizada</h2>
        <p>Puede copiarla desde aquí o agregar una nota aclaratoria.</p>
        <div className="row"><button className="primary" onClick={() => go('HC de hoy')}>Ver la HC</button><button onClick={() => go('Historial')}>Agregar nota aclaratoria</button></div>
      </section>
    );
  return <Dictation p={p} base={base} isNew={!draft} go={go} />;
}

function Dictation({ p, base, isNew, go }: { p: Patient; base: Evolution; isNew: boolean; go: (t: Tab) => void }) {
  const { data, update, by, toast } = useApp();
  const edit = usePatientEdit(p.id);
  const raw = p.dictation ?? '';
  const setRaw = (fn: (s: string) => string) => edit((q) => ({ ...q, dictation: fn(q.dictation ?? '') }));
  const [ex, setEx] = useState<Set<string>>(new Set());
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [modes, setModes] = useState<Record<string, string>>({});
  const [homes, setHomes] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState(false);
  const [doc, setDoc] = useState(false);
  const voice = useVoice((s) => setRaw((old) => (old.trim() ? `${old.trimEnd()}\n${s}` : s)));

  const at = isCurrent(base, nowLocal()) ? nowLocal() : `${base.date}T${nowLocal().slice(11)}`;
  const parsed = useMemo(() => parseDictation(raw, base, at.slice(0, 10)), [raw, base, at.slice(0, 10)]);
  const { novs, rest } = useMemo(() => {
    const items = parsed.items.map((i) => (modes[i.id] === undefined ? i : { ...i, data: { ...i.data, mode: modes[i.id] } }));
    const placed = parsed.rest.filter((s) => homes[s]).map((s) => ({ id: `suelto-${normalizeKey(s)}`, kind: 'texto' as NovKind, title: 'Texto', data: { section: homes[s], text: s.charAt(0).toUpperCase() + s.slice(1).replace(/\.?$/, '.') } as Record<string, string> }));
    return { novs: [...items, ...placed].map((i): Novedad => ({ ...i, at, by, status: 'pendiente' })), rest: parsed.rest.filter((s) => !homes[s]) };
  }, [parsed, modes, homes, at, by]);
  const res = useMemo(() => integrate(base, novs, { excluded: ex, edits }), [base, novs, ex, edits]);
  const used = res.changes.filter((c) => !ex.has(c.id));

  const left = base.unconfirmed.filter((k) => base.values[k]?.trim());

  const mic = () => {
    if (voice.on) return voice.stop();
    if (!data.settings.voiceOk) return setAsk(true);
    void voice.start();
  };
  const reset = () => { setEx(new Set()); setEdits({}); setModes({}); setHomes({}); };
  const apply = () => {
    voice.stop();
    const n = used.length;
    edit((q, b, t) => {
      const evo = draftOf(q) ?? { ...base, createdAt: t, createdBy: b };
      const mine = novs.map((x) => ({ ...x, id: uid() }));
      const map = (id: string): string => { const i = novs.findIndex((x) => id.startsWith(x.id + ':')); return mine[i].id + id.slice(novs[i].id.length); };
      const known = (id: string) => novs.some((x) => id.startsWith(x.id + ':'));
      let r: Patient = { ...q, evolutions: draftOf(q) ? q.evolutions : [...q.evolutions, evo], novedades: [...q.novedades, ...mine], dictation: rest.join('\n'), log: [...q.log, { at: t, by: b, evo: evo.id, action: 'Dictó', what: 'Texto original', to: raw }] };
      r = commitIntegration(r, evo.id, new Set([...ex].filter(known).map(map)), Object.fromEntries(Object.entries(edits).filter(([k]) => known(k)).map(([k, v]) => [map(k), v])), b, t, new Set(mine.map((x) => x.id)));
      // lo que se quitó de la lista no queda pendiente: ya se decidió
      const ids = new Set<string>(mine.map((x) => x.id));
      return { ...r, novedades: r.novedades.filter((x) => x.status !== 'pendiente' || q.novedades.some((y) => y.id === x.id)).filter((x) => x.status === 'integrada' || !ids.has(x.id)) };
    });
    reset();
    toast(`${n} ${n === 1 ? 'dato integrado' : 'datos integrados'} a la HC${rest.length ? '. Queda texto sin ubicar.' : ''}`);
  };

  return (
    <>
      <div className="dict">
        <section className="card speak">
          {voiceSupported() ? (
            <button className={`mic ${voice.on ? 'on' : ''}`} onClick={mic} aria-pressed={voice.on}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 0 0-7 0v6A3.5 3.5 0 0 0 12 15Zm6-3.5a6 6 0 0 1-12 0M12 17.5V21m-3.5 0h7" /></svg>
              {voice.on ? 'Escuchando. Pulse para parar' : 'Dictar'}
            </button>
          ) : <p className="note">Este navegador no tiene dictado. Pulse en el cuadro y use el micrófono del teclado (en Windows, tecla Windows + H).</p>}
          {voice.error && <p className="error" role="alert">{voice.error}</p>}
          <Area aria-label="Cambios del día" rows={5} value={raw} onChange={(v) => setRaw(() => v)} placeholder="También puede escribir o pegar aquí." />
          {voice.interim && <p className="interim" aria-live="off">{voice.interim}</p>}
          {!raw && !voice.on && <p className="muted small">Hable normal, sin orden. Por ejemplo: «{EXAMPLE}» <button className="link" onClick={() => setRaw(() => EXAMPLE)}>Probar con este ejemplo</button></p>}
          {rest.length > 0 && (
            <div className="rest">
              <h3>No supe dónde va</h3>
              {rest.map((s, i) => (
                <div className="item" key={i}><span className="grow">«{s}»</span>
                  <select aria-label={`Sección para: ${s}`} value="" onChange={(e) => setHomes({ ...homes, [s]: e.target.value })}><option value="">Elegir sección…</option>{TEXT_SECTIONS.map((x: SectionId) => <option key={x} value={x}>{sectionTitle(x)}</option>)}</select>
                </div>
              ))}
            </div>
          )}
          {res.changes.length > 0 && (
            <>
              <h3>Entendí {res.changes.length} {res.changes.length === 1 ? 'dato' : 'datos'}</h3>
              <ul className="got">{res.changes.map((c) => <Got key={c.id} c={c} off={ex.has(c.id)} text={edits[c.id]} mode={c.nov.data.mode ?? ''} old={c.key ? base.values[c.key] ?? '' : ''}
                toggle={() => setEx((s) => { const x = new Set(s); if (!x.delete(c.id)) x.add(c.id); return x; })} change={(v) => setEdits({ ...edits, [c.id]: v })} setMode={(m) => setModes({ ...modes, [c.nov.id]: m })} />)}</ul>
            </>
          )}
          {raw && <div className="row actions"><button className="primary big grow" disabled={!used.length} onClick={apply}>Integrar a la HC{used.length > 0 && ` (${used.length})`}</button><button className="big" onClick={() => { voice.stop(); setRaw(() => ''); reset(); }}>Borrar</button></div>}
        </section>
        <Live p={p} before={base} after={res.evolution} isNew={isNew} changed={used.length > 0} go={go} same={() => { edit((q, b, t) => { const d = draftOf(q); return d ? editEvolution(q, d.id, (e) => ({ ...e, unconfirmed: [] }), { at: t, by: b, action: 'Confirmó', what: `Sigue igual: ${left.map((k) => FIELD[k].label).join(', ')}` }) : q; }); toast('Confirmado como vigente hoy'); }} left={left.length} copy={() => setDoc(true)} />
      </div>
      <details className="more" open={pendingOf(p).length > 0 || undefined}><summary>Otras formas de registrar</summary><NovedadesTab p={p} go={go} /></details>
      {ask && <Consent onClose={() => setAsk(false)} onOk={() => { update((d) => ({ ...d, settings: { ...d.settings, voiceOk: true } })); setAsk(false); void voice.start(); }} />}
      {doc && <Modal wide title="HC completa" onClose={() => setDoc(false)}><DocView p={p} e={base} /></Modal>}
    </>
  );
}

function Got({ c, off, text, mode, old, toggle, change, setMode }: { c: Change; off: boolean; text?: string; mode: string; old: string; toggle: () => void; change: (v: string) => void; setMode: (m: string) => void }) {
  const f = c.key ? FIELD[c.key] : undefined;
  const isVal = c.nov.kind === 'valores';
  const v = text ?? c.edit ?? '';
  const n = f && isVal ? num(f.key, v) : null;
  const odd = !!f && isVal && (f.type === 'num' || f.type === 'int') && (n === null || (!!f.ok && (n < f.ok[0] || n > f.ok[1])));
  return (
    <li className={off ? 'off' : ''}>
      <span className="what">{isVal ? c.label.replace(/ \(.*\)/, '') : c.nov.kind === 'texto' ? sectionTitle(c.section) : c.label}</span>
      {isVal && !off ? <input aria-label={c.label} value={v} inputMode={f?.type === 'text' || c.key?.startsWith('bal') ? undefined : 'decimal'} className={f?.type === 'text' ? 'grow' : 'w'} onChange={(e) => change(e.target.value)} />
        : c.nov.kind === 'texto' && !off ? <div className="grow"><Area rows={1} aria-label={c.label} value={v} onChange={change} /></div>
        : <span className="grow">{c.nov.kind === 'valores' ? show(c.key!, v) : c.nov.kind === 'texto' ? v : c.after}</span>}
      {isVal && c.before && !off && <span className="prev">antes {c.before}</span>}
      <button className="small ghost" onClick={toggle} aria-label={off ? `Incluir ${c.label}` : `Quitar ${c.label}`}>{off ? 'Incluir' : 'Quitar'}</button>
      {odd && !off && <span className="flag full">⚠ Valor improbable, revíselo</span>}
      {c.nov.kind === 'texto' && !off && old.trim() && c.nov.data.section !== 'analisis' && (
        <label className="check full small"><input type="checkbox" checked={mode === 'reemplazar'} onChange={(e) => setMode(e.target.checked ? 'reemplazar' : '')} />Reemplaza lo anterior</label>
      )}
    </li>
  );
}

/** La HC de hoy con lo dictado resaltado, mientras se habla. */
function Live({ p, before, after, isNew, changed, go, copy, same, left }: { same: () => void; left: number; p: Patient; before: Evolution; after: Evolution; isNew: boolean; changed: boolean; go: (t: Tab) => void; copy: () => void }) {
  const A = evolutionSections(p, before), B = evolutionSections(p, after);
  const first = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const get = (id: string) => A.find((s) => s.id === id)?.text ?? '';
  const mine = B.filter((s) => s.text !== get(s.id));
  const key = mine.at(-1)?.id;
  useEffect(() => { const b = box.current, f = first.current; if (b && f) b.scrollTo({ top: f.offsetTop - 12, behavior: 'smooth' }); }, [key]);
  return (
    <section className="card live">
      <div className="row between"><h2>HC {before.shift === 'DIA' ? 'día' : 'noche'} {fmtDate(before.date)}</h2>
        <div className="row tight"><button className="small" disabled={isNew} onClick={() => go('HC de hoy')}>Editar</button><button className={`small ${changed || isNew ? '' : 'primary'}`} disabled={isNew || changed} onClick={copy}>Copiar</button></div>
      </div>
      {changed && <p className="muted small">Resaltado: lo que se agregará al integrar.</p>}
      {!changed && !isNew && left > 0 && <div className="note same"><span className="grow">{left} {left === 1 ? 'dato copiado' : 'datos copiados'} de la HC anterior. Léalos abajo antes de confirmar.</span><button className="small" onClick={same}>Lo demás sigue igual</button></div>}
      <div className="paper" ref={box}>
        {B.map((s) => <section key={s.id} ref={s.id === key ? first : undefined}><pre>{s.text === get(s.id) ? s.text : <Diff a={get(s.id)} b={s.text} />}</pre></section>)}
      </div>
    </section>
  );
}

function Consent({ onClose, onOk }: { onClose: () => void; onOk: () => void }) {
  const [st, setSt] = useState('');
  useEffect(() => { void localVoice().then(setSt); }, []);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Antes de dictar" onClose={onClose}>
      <div className="stack">
        {st === 'available' ? <p>La voz se transcribe en este equipo. El audio no sale de él.</p> : (
          <>
            <p>Quien convierte la voz en texto es el navegador: Chrome y Edge envían el audio a Google o Microsoft, y Safari puede enviarlo a Apple. HC UCI no guarda el audio.</p>
            <p className="note">No dicte el nombre, la cédula ni otros datos que identifiquen al paciente.</p>
            {(st === 'downloadable' || st === 'downloading') && <button disabled={busy} onClick={async () => { setBusy(true); await installLocalVoice(); setSt(await localVoice()); setBusy(false); }}>{busy ? 'Descargando…' : 'Descargar la voz en español y transcribir en este equipo'}</button>}
          </>
        )}
        <button className="primary big" onClick={onOk}>Entendido, dictar</button>
      </div>
    </Modal>
  );
}
