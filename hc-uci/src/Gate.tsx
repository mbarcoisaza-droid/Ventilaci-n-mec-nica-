import { useState } from 'react';
import { Professional, uid } from './model';
import { L, useBusy } from './ui';
import { Vault } from './vault';

export function Gate({ v }: { v: Vault }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [restore, setRestore] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const { busy, error, setError, run } = useBusy();
  if (v.status === 'cargando') return <main className="gate"><p>Cargando…</p></main>;
  if (v.status === 'sin-soporte')
    return <main className="gate"><h1>HC UCI</h1><p>Este navegador no permite guardar los datos cifrados. Abra la app en Chrome, Edge o Safari actualizado, por https y fuera del modo privado.</p></main>;
  const isNew = v.status === 'nuevo';
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isNew && restore) {
      if (!file) return setError('Seleccione el archivo de la copia.');
      return void run(() => v.restoreNew(file, a));
    }
    if (isNew) {
      if (a.length < 10) return setError('Use al menos 10 caracteres.');
      if (a !== b) return setError('Las contraseñas no coinciden.');
    }
    void run(() => (isNew ? v.create(a) : v.unlock(a)));
  };
  return (
    <main className="gate">
      <h1>HC UCI</h1>
      <p>{isNew ? (restore ? 'Restaurar una copia de seguridad en este dispositivo.' : 'Cree la contraseña que cifrará las historias en este dispositivo.') : 'Escriba la contraseña para abrir las historias.'}</p>
      <form onSubmit={submit}>
        {isNew && restore && <L label="Archivo de la copia"><input type="file" accept=".hcuci,.json,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></L>}
        <L label={restore ? 'Contraseña de la copia' : 'Contraseña'}><input type="password" autoFocus required value={a} autoComplete={isNew && !restore ? 'new-password' : 'current-password'} onChange={(e) => setA(e.target.value)} /></L>
        {isNew && !restore && (
          <>
            <L label="Repita la contraseña"><input type="password" required value={b} autoComplete="new-password" onChange={(e) => setB(e.target.value)} /></L>
            <p className="note">Si olvida esta contraseña, los datos no se pueden recuperar.</p>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Un momento…' : isNew ? (restore ? 'Restaurar' : 'Crear') : 'Abrir'}</button>
      </form>
      {isNew && <button className="link" onClick={() => { setRestore(!restore); setError(''); }}>{restore ? 'Empezar sin copia' : 'Tengo una copia de seguridad'}</button>}
    </main>
  );
}

export function ProForm({ onAdd, cta = 'Agregar' }: { onAdd: (p: Professional) => void; cta?: string }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  return (
    <form className="grid" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; onAdd({ id: uid(), name: name.trim(), role: role.trim() }); setName(''); setRole(''); }}>
      <L label="Nombre, como firma"><input required value={name} onChange={(e) => setName(e.target.value)} /></L>
      <L label="Cargo"><input value={role} placeholder="Residente Medicina de Urgencias" onChange={(e) => setRole(e.target.value)} /></L>
      <button className="primary">{cta}</button>
    </form>
  );
}

export function WhoAmI({ v, pick }: { v: Vault; pick: (p: Professional) => void }) {
  const list = v.data!.professionals;
  return (
    <main className="gate">
      <h1>¿Quién registra?</h1>
      <p>Los cambios de esta sesión quedan a este nombre.</p>
      <div className="stack">{list.map((p) => <button key={p.id} className="who" onClick={() => pick(p)}><b>{p.name}</b><span>{p.role}</span></button>)}</div>
      <h2>{list.length ? 'Agregar otra persona' : 'Agregue a la primera persona'}</h2>
      <ProForm cta="Agregar y entrar" onAdd={(p) => { v.update((d) => ({ ...d, professionals: [...d.professionals, p] })); pick(p); }} />
    </main>
  );
}
