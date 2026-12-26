import { useEffect, useMemo, useRef, useState } from 'react';
import { BEDS, Patient, uid } from './model';
import { draftOf, lastEvolution, pendingOf, sorted, value } from './logic';
import { ageAt, fmtDate, nowLocal, plain, stay, today } from './util';
import { AppCtx, L, Modal } from './ui';
import { useVault } from './vault';
import { Gate, WhoAmI } from './Gate';
import { PatientView } from './PatientView';
import { SettingsView } from './SettingsView';
import { demoPatient } from './demo';

export default function App() {
  const v = useVault();
  const [byId, setById] = useState<string | null>(null);
  const [view, setView] = useState<{ v: 'camas' | 'config' } | { v: 'paciente'; id: string }>({ v: 'camas' });
  const [msg, setMsg] = useState('');

  useEffect(() => { if (v.status === 'bloqueado') { setById(null); setView({ v: 'camas' }); } }, [v.status]);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 3500); return () => clearTimeout(t); }, [msg]);
  const theme = v.data?.settings.theme ?? 'auto';
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { window.scrollTo(0, 0); }, [view]);

  const me = v.data?.professionals.find((p) => p.id === byId);
  const by = me?.name ?? '';
  const ctx = useMemo(() => ({ data: v.data!, by, update: v.update, toast: setMsg }), [v.data, by, v.update]);

  if (v.status !== 'abierto' || !v.data) return <Gate v={v} />;
  if (!me) return <WhoAmI v={v} pick={(p) => setById(p.id)} />;
  const patient = view.v === 'paciente' ? v.data.patients.find((p) => p.id === view.id) : undefined;

  return (
    <AppCtx.Provider value={ctx}>
      <header className="top no-print">
        <button className="brand" onClick={() => setView({ v: 'camas' })}>HC UCI</button>
        <span className={`save ${v.save}`} role="status">{{ guardado: 'Guardado', guardando: 'Guardando…', error: 'Sin guardar', conflicto: 'Sin guardar' }[v.save]}</span>
        <span className="grow" />
        <button className="ghost" onClick={() => setById(null)} title="Cambiar de persona">{me.name}</button>
        <button className="ghost" onClick={() => setView({ v: 'config' })}>Configuración</button>
        <button onClick={async () => { if (!(await v.lock()) && confirm('Hay cambios que no se pudieron guardar. ¿Bloquear y perderlos?')) void v.lock(true); }}>Bloquear</button>
      </header>
      {v.save === 'error' && <div className="banner" role="alert">No se pudo guardar. Compruebe el espacio del dispositivo. <button onClick={() => void v.retry()}>Reintentar</button></div>}
      {v.save === 'conflicto' && <div className="banner" role="alert">Las historias se modificaron en otra ventana. Copie lo que acaba de escribir y recargue. <button onClick={() => void v.lock(true)}>Recargar sin guardar</button></div>}
      <main>
        {view.v === 'config' ? <SettingsView v={v} /> : patient ? <PatientView key={patient.id} p={patient} back={() => setView({ v: 'camas' })} /> : <Beds patients={v.data.patients} by={by} open={(id) => setView({ v: 'paciente', id })} add={(p) => v.update((d) => ({ ...d, patients: [...d.patients, p] }))} />}
      </main>
      {msg && <Toast key={msg} text={msg} />}
    </AppCtx.Provider>
  );
}

/** Como «popover» se ve también por encima de los diálogos abiertos. */
function Toast({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.showPopover?.(); }, []);
  return <div ref={ref} className="toast" role="status" {...{ popover: 'manual' }}>{text}</div>;
}

function Beds({ patients, open, add, by }: { patients: Patient[]; open: (id: string) => void; add: (p: Patient) => void; by: string }) {
  const [bed, setBed] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const here = patients.filter((p) => p.bed !== null);
  const old = patients.filter((p) => p.bed === null && (!q.trim() || plain(`${p.name} ${p.doc}`).includes(plain(q.trim())))).sort((a, b) => (b.discharged ?? '').localeCompare(a.discharged ?? ''));
  const demo = () => { const free = Array.from({ length: BEDS }, (_, i) => i + 1).find((b) => !here.some((p) => p.bed === b)); if (free) { const p = demoPatient(free, by); add(p); open(p.id); } };
  return (
    <>
      <div className="row between"><h1>Camas</h1><p className="muted">{here.length} de {BEDS} ocupadas · {fmtDate(today())}</p></div>
      <div className="beds">
        {Array.from({ length: BEDS }, (_, i) => i + 1).map((b) => {
          const p = here.find((x) => x.bed === b);
          return p ? <BedCard key={b} p={p} open={() => open(p.id)} /> : (
            <button key={b} className="bed free" onClick={() => setBed(b)}><span className="bednum">{b}</span><span>Ingresar paciente</span></button>
          );
        })}
      </div>
      {!patients.length && <p className="note">Para conocer la app sin datos reales: <button className="link" onClick={demo}>cargar un paciente DEMO</button></p>}
      {patients.some((p) => p.bed === null) && (
        <section className="card">
          <h2>Egresados</h2>
          <L label="Buscar por nombre o cédula"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></L>
          <ul className="list">{old.map((p) => <li key={p.id}><button className="link" onClick={() => open(p.id)}>{p.name}</button> <span className="muted">C.C. {p.doc || '—'} · egresó {fmtDate(p.discharged)}</span></li>)}</ul>
          {!old.length && <p className="muted">Sin resultados.</p>}
        </section>
      )}
      {bed !== null && <PatientForm title={`Ingresar en cama ${bed}`} cta="Ingresar" onClose={() => setBed(null)} onSave={(x) => {
        const p: Patient = { id: uid(), ...x, bed, evolutions: [], novedades: [], series: [], log: [{ at: nowLocal(), by, action: 'Ingresó', what: `Cama ${bed}` }] };
        add(p); setBed(null); open(p.id);
      }} />}
    </>
  );
}

function BedCard({ p, open }: { p: Patient; open: () => void }) {
  const last = lastEvolution(p);
  const t = today();
  const e = draftOf(p) ?? sorted(p).filter((x) => x.date === t).at(-1);
  const state = !e ? 'Evolución pendiente' : e.status === 'final' ? 'Evolución finalizada' : e.date === t ? 'Borrador' : `Borrador del ${fmtDate(e.date).slice(0, 5)}`;
  const n = pendingOf(p).length;
  // soporte de la última evolución que lo registre, con su fecha si no es de hoy
  const vent = sorted(p).reverse().find((x) => x.values.modo?.trim());
  const stamp = (x: { date: string }) => (x.date === t ? '' : ` (${fmtDate(x.date).slice(0, 5)})`);
  const age = ageAt(p.birth, t);
  return (
    <button className="bed" onClick={open}>
      <span className="bednum">{p.bed}</span>
      <strong>{p.name}</strong>
      <span className="muted">{age !== null && `${age} años · `}{stay(p.admitted, t)}</span>
      <span className="clamp">{last?.dx[0]?.text ?? 'Sin diagnósticos'}</span>
      <span className="muted">{vent ? `${value(vent, 'modo')}${stamp(vent)}` : 'Ventilación sin registrar'}{last?.values.vaso?.trim() && ` · Vasoactivo: ${last.values.vaso}${stamp(last)}`}</span>
      <span className="row tight">
        <span className={`chip ${!e ? 'warn' : e.status === 'final' ? 'ok' : 'info'}`}>{!e ? '○' : e.status === 'final' ? '✓' : '✎'} {state}</span>
        {n > 0 && <span className="chip warn">{n} sin integrar</span>}
      </span>
    </button>
  );
}

type PF = Pick<Patient, 'name' | 'doc' | 'birth' | 'admitted'>;
export function PatientForm({ title, cta, init, onClose, onSave }: { title: string; cta: string; init?: PF; onClose: () => void; onSave: (p: PF) => void }) {
  const [x, setX] = useState<PF>(init ?? { name: '', doc: '', birth: '', admitted: today() });
  const set = (k: keyof PF) => (e: React.ChangeEvent<HTMLInputElement>) => setX({ ...x, [k]: e.target.value });
  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave({ ...x, name: x.name.trim(), doc: x.doc.trim() }); }}>
        <L label="Nombre completo"><input required autoFocus autoComplete="off" value={x.name} onChange={set('name')} /></L>
        <L label="Cédula"><input inputMode="numeric" autoComplete="off" value={x.doc} onChange={set('doc')} /></L>
        <L label="Fecha de nacimiento" hint={ageAt(x.birth, today()) !== null ? `${ageAt(x.birth, today())} años` : undefined}><input type="date" required max={today()} value={x.birth} onChange={set('birth')} /></L>
        <L label="Ingreso a UCI"><input type="date" required max={today()} value={x.admitted} onChange={set('admitted')} /></L>
        <button className="primary">{cta}</button>
      </form>
    </Modal>
  );
}
