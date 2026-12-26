import { useState } from 'react';
import { BEDS, Patient } from './model';
import { draftOf, pendingOf } from './logic';
import { ageAt, fmtDate, nowLocal, stay, today } from './util';
import { L, Modal, useApp, usePatientEdit } from './ui';
import { PatientForm } from './App';
import { DictarTab } from './DictarTab';
import { EvolutionTab } from './EvolutionTab';
import { HistoryTab } from './HistoryTab';
import { TrendsTab } from './TrendsTab';

const TABS = ['Dictar', 'HC de hoy', 'Historial', 'Tendencias'] as const;
export type Tab = (typeof TABS)[number];

export function PatientView({ p, back }: { p: Patient; back: () => void }) {
  const [tab, setTab] = useState<Tab>('Dictar');
  const [dlg, setDlg] = useState<'' | 'datos' | 'cama' | 'egreso'>('');
  const edit = usePatientEdit(p.id);
  const n = pendingOf(p).length;
  const age = ageAt(p.birth, today()) ?? (p.age || null);
  return (
    <>
      <div className="phead no-print">
        <button className="ghost" onClick={back}>← Camas</button>
        <div className="grow">
          <h1>{p.bed !== null && <span className="bednum">{p.bed}</span>} {p.name}</h1>
          <p className="muted">{age !== null && `${age} años · `}C.C. {p.doc || '—'} · {p.bed === null ? `Egresó ${fmtDate(p.discharged)}${p.dischargeNote ? `: ${p.dischargeNote}` : ''}` : stay(p.admitted, today())}</p>
        </div>
        <div className="row tight">
          <button className="small" onClick={() => setDlg('datos')}>Datos</button>
          <button className="small" onClick={() => setDlg('cama')}>{p.bed === null ? 'Reingresar' : 'Trasladar'}</button>
          {p.bed !== null && <button className="small" onClick={() => setDlg('egreso')}>Egresar</button>}
        </div>
      </div>
      <div className="tabs no-print" role="tablist">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}{t === 'Dictar' && n > 0 && <span className="count">{n}</span>}</button>)}
      </div>
      {tab === 'Dictar' && <DictarTab p={p} go={setTab} />}
      {tab === 'HC de hoy' && <EvolutionTab p={p} go={setTab} />}
      {tab === 'Historial' && <HistoryTab p={p} />}
      {tab === 'Tendencias' && <TrendsTab p={p} />}

      {dlg === 'datos' && <PatientForm title="Datos del paciente" cta="Guardar" init={p} allowNoBirth={!!p.age} onClose={() => setDlg('')} onSave={(x) => {
        const f = (o: typeof x) => [o.name, o.doc, fmtDate(o.birth), fmtDate(o.admitted)].join(' · ');
        edit((q, by, now) => ({ ...q, name: x.name, doc: x.doc, birth: x.birth, admitted: x.admitted, log: f(q) === f(x) ? q.log : [...q.log, { at: now, by, action: 'Editó', what: 'Datos del paciente', from: f(q), to: f(x) }] }));
        setDlg('');
      }} />}
      {dlg === 'cama' && <BedDialog p={p} onClose={() => setDlg('')} />}
      {dlg === 'egreso' && <DischargeDialog p={p} onClose={() => setDlg('')} done={back} />}
    </>
  );
}

function BedDialog({ p, onClose }: { p: Patient; onClose: () => void }) {
  const { data, update, by } = useApp();
  const move = (b: number) => {
    const now = nowLocal();
    update((d) => ({
      ...d,
      patients: d.patients.map((x) => {
        const log = (what: string) => [...x.log, { at: now, by, action: p.bed === null ? 'Reingresó' : 'Trasladó', what }];
        if (x.id === p.id) return { ...x, bed: b, discharged: undefined, dischargeNote: undefined, log: log(p.bed === null ? `Cama ${b}` : `Cama ${p.bed} → ${b}`) };
        if (x.bed === b && p.bed !== null) return { ...x, bed: p.bed, log: log(`Cama ${b} → ${p.bed}`) };
        return x;
      }),
    }));
    onClose();
  };
  return (
    <Modal title={p.bed === null ? 'Reingresar en cama' : 'Trasladar a cama'} onClose={onClose}>
      <div className="stack">
        {Array.from({ length: BEDS }, (_, i) => i + 1).filter((b) => b !== p.bed).map((b) => {
          const o = data.patients.find((x) => x.bed === b);
          return <button key={b} disabled={!!o && p.bed === null} onClick={() => move(b)}>Cama {b} · {o ? (p.bed === null ? `ocupada por ${o.name}` : `intercambiar con ${o.name}`) : 'libre'}</button>;
        })}
      </div>
    </Modal>
  );
}

function DischargeDialog({ p, onClose, done }: { p: Patient; onClose: () => void; done: () => void }) {
  const edit = usePatientEdit(p.id);
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const n = pendingOf(p).length;
  return (
    <Modal title="Egresar paciente" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        edit((q, by, now) => ({ ...q, bed: null, discharged: date, dischargeNote: note.trim(), log: [...q.log, { at: now, by, action: 'Egresó', what: `Cama ${q.bed}`, to: note.trim() }] }));
        done();
      }}>
        <p>La historia se archiva y se puede consultar en Egresados.</p>
        {(n > 0 || draftOf(p)) && <p className="note">Queda {[draftOf(p) && 'una evolución en borrador', n > 0 && `${n} novedad(es) sin integrar`].filter(Boolean).join(' y ')}.</p>}
        <L label="Fecha de egreso"><input type="date" required min={p.admitted} max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></L>
        <L label="Destino o condición"><input value={note} placeholder="Traslado a hospitalización" onChange={(e) => setNote(e.target.value)} /></L>
        <button className="primary">Egresar</button>
      </form>
    </Modal>
  );
}
