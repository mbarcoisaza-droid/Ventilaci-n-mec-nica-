import { useMemo, useState } from 'react';
import { Patient, uid } from './model';
import { addImported } from './logic';
import { importHC } from './importar';
import { ageAt, fmtDate, nowLocal, today } from './util';
import { L, Modal, useApp } from './ui';

export function AdmitDialog({ bed, onClose, onDone }: { bed: number; onClose: () => void; onDone: (p: Patient) => void }) {
  const { by } = useApp();
  const [raw, setRaw] = useState('');
  const [own, setOwn] = useState<Partial<Record<'name' | 'doc' | 'birth' | 'admitted', string>>>({});
  const [err, setErr] = useState('');
  const hc = useMemo(() => (raw.trim() ? importHC(raw, today()) : null), [raw]);
  const x = { name: own.name ?? hc?.name ?? '', doc: own.doc ?? hc?.doc ?? '', birth: own.birth ?? '', admitted: own.admitted ?? today() };
  const set = (k: keyof typeof own) => (e: React.ChangeEvent<HTMLInputElement>) => setOwn({ ...own, [k]: e.target.value });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const now = nowLocal();
    let p: Patient = { id: uid(), name: x.name.trim(), doc: x.doc.trim(), birth: x.birth, age: hc?.age || undefined, admitted: x.admitted, bed, evolutions: [], novedades: [], series: [], log: [{ at: now, by, action: 'Ingresó', what: `Cama ${bed}` }] };
    try { if (hc?.found) p = addImported(p, hc, raw, by, now); } catch (z) { return setErr((z as Error).message); }
    onDone(p);
  };
  return (
    <Modal title={`Cama ${bed}`} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <L label="Pegue aquí la última HC del paciente"><textarea className="paste" rows={7} value={raw} placeholder="Opcional. Se leen solos el nombre, los diagnósticos, el examen, los antibióticos y el plan." onChange={(e) => setRaw(e.target.value)} /></L>
        {hc && (hc.found ? <p className="okbox">✓ HC del {fmtDate(hc.date)}: {hc.evo.dx!.length} diagnósticos, {Object.keys(hc.evo.values!).length} datos, {hc.evo.abx!.length} antibióticos, {hc.evo.micro!.length} cultivos.</p>
          : <p className="note">No encontré secciones como «DIAGNÓSTICOS:» o «CARDIOVASCULAR:». Pegue la evolución completa.</p>)}
        <L label="Nombre completo"><input required autoComplete="off" value={x.name} onChange={set('name')} /></L>
        <div className="grid2">
          <L label="Cédula"><input inputMode="numeric" autoComplete="off" value={x.doc} onChange={set('doc')} /></L>
          <L label={hc?.age ? 'Fecha de nacimiento (opcional)' : 'Fecha de nacimiento'} hint={ageAt(x.birth, today()) !== null ? `${ageAt(x.birth, today())} años` : hc?.age ? `La HC dice ${hc.age} años` : undefined}><input type="date" required={!hc?.age} max={today()} value={x.birth} onChange={set('birth')} /></L>
          <L label="Ingreso a UCI"><input type="date" required max={today()} value={x.admitted} onChange={set('admitted')} /></L>
        </div>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary big" disabled={!!raw.trim() && !hc?.found}>Continuar</button>
      </form>
    </Modal>
  );
}
