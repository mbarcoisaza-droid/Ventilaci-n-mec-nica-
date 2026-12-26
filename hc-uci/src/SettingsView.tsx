import { useState } from 'react';
import { AppData, FIELDS, sectionTitle } from './model';
import { ProForm } from './Gate';
import { Area, download, L, Modal, useApp, useBusy } from './ui';
import { today } from './util';
import { Vault } from './vault';

export function SettingsView({ v }: { v: Vault }) {
  const { data, update, toast } = useApp();
  const set = (s: Partial<AppData['settings']>) => update((d) => ({ ...d, settings: { ...d.settings, ...s } }));
  const [restore, setRestore] = useState(false);
  const { busy, error, run } = useBusy();
  const [pw, setPw] = useState({ a: '', b: '', c: '' });
  return (
    <>
      <h1>Configuración</h1>
      <section className="card">
        <h2>Copia de seguridad</h2>
        <p>Las historias están solo en este dispositivo. Descargue una copia cifrada con frecuencia: se abre con la contraseña actual.</p>
        <div className="row">
          <button className="primary" onClick={() => void run(async () => download(JSON.stringify(await v.backup()), `hc-uci-${today()}.hcuci`, 'application/json'))}>Descargar copia</button>
          <button onClick={() => setRestore(true)}>Restaurar copia</button>
        </div>
      </section>
      <section className="card">
        <h2>Equipo y firmas</h2>
        <ul className="list">{data.professionals.map((p) => <li key={p.id} className="item"><span className="grow"><b>{p.name}</b> <span className="muted">{p.role}</span></span><button className="small" disabled={data.professionals.length === 1} onClick={() => update((d) => ({ ...d, professionals: d.professionals.filter((x) => x.id !== p.id) }))}>Quitar</button></li>)}</ul>
        <ProForm onAdd={(p) => update((d) => ({ ...d, professionals: [...d.professionals, p] }))} />
      </section>
      <section className="card">
        <h2>Apariencia</h2>
        <div className="seg" role="group" aria-label="Apariencia">{([['auto', 'Automática'], ['claro', 'Clara'], ['oscuro', 'Oscura']] as const).map(([k, t]) => <button key={k} aria-pressed={data.settings.theme === k} onClick={() => set({ theme: k })}>{t}</button>)}</div>
      </section>
      <details className="card">
        <summary>Rangos de referencia</summary>
        <p className="muted">Ajústelos a los del laboratorio de la institución. Se usan en las alertas y en las gráficas.</p>
        <div className="grid2">{FIELDS.filter((f) => f.ref).map((f) => <RangeRow key={f.key} label={f.label} unit={f.unit} cur={data.settings.ranges[f.key] ?? f.ref!} own={!!data.settings.ranges[f.key]} save={(r) => { const x = { ...data.settings.ranges }; if (r) x[f.key] = r; else delete x[f.key]; set({ ranges: x }); }} />)}</div>
      </details>
      <details className="card">
        <summary>Textos de «Examen normal»</summary>
        <div className="stack">{FIELDS.filter((f) => f.normal).map((f) => <L key={f.key} label={sectionTitle(f.section)}><Area value={data.settings.normals[f.key] ?? f.normal!} onChange={(t) => set({ normals: { ...data.settings.normals, [f.key]: t } })} /></L>)}</div>
      </details>
      <details className="card">
        <summary>Cambiar la contraseña</summary>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(async () => {
          if (pw.b.length < 10) throw new Error('Use al menos 10 caracteres.');
          if (pw.b !== pw.c) throw new Error('Las contraseñas no coinciden.');
          await v.changePassword(pw.a, pw.b);
          setPw({ a: '', b: '', c: '' });
          toast('Contraseña cambiada. Las copias anteriores conservan la contraseña antigua.');
        }); }}>
          <L label="Contraseña actual"><input type="password" required autoComplete="current-password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></L>
          <L label="Contraseña nueva"><input type="password" required autoComplete="new-password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} /></L>
          <L label="Repita la contraseña nueva"><input type="password" required autoComplete="new-password" value={pw.c} onChange={(e) => setPw({ ...pw, c: e.target.value })} /></L>
          {error && <p className="error" role="alert">{error}</p>}
          <button disabled={busy}>Cambiar</button>
        </form>
      </details>
      <p className="muted">La app documenta: no diagnostica ni prescribe. La historia clínica oficial es la del sistema de la institución.</p>
      {restore && <RestoreDialog v={v} onClose={() => setRestore(false)} />}
    </>
  );
}

function RangeRow({ label, unit, cur, own, save }: { label: string; unit?: string; cur: [number, number]; own: boolean; save: (r: [number, number] | null) => void }) {
  const [t, setT] = useState<[string, string]>([String(cur[0]), String(cur[1])]);
  const n = t.map((x) => Number(x.replace(',', '.')));
  const bad = t.some((x) => !x.trim()) || n.some(Number.isNaN) || n[0] >= n[1];
  const ch = (i: 0 | 1) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const x: [string, string] = [...t];
    x[i] = e.target.value;
    setT(x);
    const [a, b] = x.map((s) => Number(s.replace(',', '.')));
    if (x.every((s) => s.trim()) && a < b) save([a, b]);
  };
  return (
    <fieldset><legend>{label} {unit && <i>{unit}</i>}</legend>
      <div className="row tight"><input className="w" inputMode="decimal" aria-label={`${label}, mínimo`} value={t[0]} onChange={ch(0)} /> a <input className="w" inputMode="decimal" aria-label={`${label}, máximo`} value={t[1]} onChange={ch(1)} />{own && <span className="muted">Personalizado</span>}</div>
      {bad && <small className="error">Rango no válido: se conserva el anterior.</small>}
    </fieldset>
  );
}

function RestoreDialog({ v, onClose }: { v: Vault; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [pw, setPw] = useState('');
  const [ready, setReady] = useState<AppData | null>(null);
  const { busy, error, run } = useBusy();
  const { toast, data } = useApp();
  return (
    <Modal title="Restaurar copia" onClose={onClose}>
      {!ready ? (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(async () => setReady((await v.readBackup(file!, pw)).data)); }}>
          <L label="Archivo"><input type="file" required accept=".hcuci,.json,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></L>
          <L label="Contraseña de la copia"><input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} /></L>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>Leer copia</button>
        </form>
      ) : (
        <div className="stack">
          <p>La copia tiene {ready.patients.length} pacientes. Reemplazará los {data.patients.length} que hay ahora en este dispositivo, que no se podrán recuperar sin otra copia.</p>
          <button onClick={onClose}>Cancelar</button>
          <button className="primary" onClick={() => { v.put(ready); toast('Copia restaurada'); onClose(); }}>Reemplazar todo</button>
        </div>
      )}
    </Modal>
  );
}
