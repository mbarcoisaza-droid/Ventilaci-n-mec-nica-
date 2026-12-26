import { createContext, ReactNode, useContext, useEffect, useId, useRef, useState } from 'react';
import { AppData, Evolution, Field, Mark, Patient } from './model';
import { mapPatient } from './logic';
import { evolutionSections, evolutionText } from './text';
import { diffWords } from './diff';
import { buildDocx } from './docx';
import { fmtDateTime, nowLocal } from './util';

export interface Ctx { data: AppData; by: string; update: (fn: (d: AppData) => AppData) => void; toast: (s: string) => void }
export const AppCtx = createContext<Ctx>(null!);
export const useApp = () => useContext(AppCtx);
/** Cambia un paciente con el autor y la hora actuales. */
export function usePatientEdit(id: string) {
  const { update, by } = useApp();
  return (fn: (p: Patient, by: string, now: string) => Patient) => update((d) => mapPatient(d, id, (p) => fn(p, by, nowLocal())));
}

export function Modal({ title, onClose, children, wide, actions }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; actions?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2 id={id}>{title}</h2><button type="button" className="ghost" onClick={onClose} aria-label="Cerrar">✕</button></header>
      <div className="modal-body">{children}</div>
      {actions && <footer>{actions}</footer>}
    </dialog>
  );
}

export function L({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

/** Entrada según el tipo de campo, con teclado numérico en móviles. */
export function FieldInput({ f, value, onChange, label, describedBy }: { f: Field; value: string; onChange: (v: string) => void; label?: string; describedBy?: string }) {
  const list = useId();
  const common = { value, 'aria-label': label ?? f.label, 'aria-describedby': describedBy, autoComplete: 'off' };
  if (f.type === 'area') return <Area {...common} onChange={onChange} rows={f.key === 'analisis' ? 8 : 2} />;
  // el balance y el RASS necesitan signo, ausente en muchos teclados decimales
  const signed = !!f.ok && f.ok[0] < 0;
  const mode = f.type === 'text' ? undefined : signed ? 'text' : 'decimal';
  return (
    <>
      <input {...common} inputMode={mode} list={f.options ? list : undefined} onChange={(e) => onChange(e.target.value)} />
      {f.options && <datalist id={list}>{f.options.map((o) => <option key={o} value={o} />)}</datalist>}
    </>
  );
}

export function Area({ value, onChange, rows = 2, ...rest }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; 'aria-label'?: string; 'aria-describedby'?: string; autoComplete?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = ref.current!; t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; }, [value]);
  return <textarea ref={ref} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />;
}

export const MarkTag = ({ m }: { m?: Mark }) => (m ? <span className="mark" title="Integrado desde Novedades">✓ {fmtDateTime(m.at)} · {m.by}</span> : null);

export function Diff({ a, b }: { a: string; b: string }) {
  return <span className="diff">{diffWords(a, b).map((p, i) => (p.t === 'add' ? <ins key={i}>{p.s}</ins> : p.t === 'del' ? <del key={i}>{p.s}</del> : <span key={i}>{p.s}</span>))}</span>;
}

export async function copyText(s: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(s);
    return true;
  } catch {
    const t = document.createElement('textarea');
    t.value = s;
    (document.querySelector('dialog[open]') ?? document.body).append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }
}

export function download(data: BlobPart, name: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/** Documento final con copiar por sección, imprimir y Word. */
export function DocView({ p, e }: { p: Patient; e: Evolution }) {
  const { toast } = useApp();
  const secs = evolutionSections(p, e);
  const full = evolutionText(p, e);
  const copy = async (s: string, what: string) => toast((await copyText(s)) ? `${what}: copiado` : 'El navegador no permitió copiar. Seleccione el texto a mano.');
  const word = () => download(
    buildDocx([...secs, ...e.addenda.map((a) => ({ id: 'nota', title: 'Nota', text: `NOTA ACLARATORIA ${fmtDateTime(a.at)} - ${a.by}:\n${a.text}` }))]),
    `Evolucion-cama${p.bed ?? ''}-${e.date}-${e.shift.toLowerCase()}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  return (
    <div>
      <div className="row no-print">
        <button className="primary" onClick={() => copy(full, 'HC completa')}>Copiar HC completa</button>
        <button onClick={() => window.print()}>Imprimir / PDF</button>
        <button onClick={word}>Descargar Word</button>
      </div>
      <div className="doc">
        {secs.map((s) => (
          <section key={s.id}>
            <button className="ghost small" onClick={() => copy(s.text, s.title)} aria-label={`Copiar ${s.title}`}>Copiar</button>
            <pre>{s.text}</pre>
          </section>
        ))}
        {e.addenda.map((a, i) => <section key={i} className="nota"><pre>{`NOTA ACLARATORIA ${fmtDateTime(a.at)} - ${a.by}:\n${a.text}`}</pre></section>)}
      </div>
      <PrintText text={full} />
    </div>
  );
}

/** Copia del texto fuera de los diálogos, visible solo al imprimir. */
function PrintText({ text }: { text: string }) {
  useEffect(() => {
    const el = document.createElement('pre');
    el.id = 'print';
    el.textContent = text;
    document.body.append(el);
    return () => el.remove();
  }, [text]);
  return null;
}

export function useBusy() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (e) { setError(e instanceof Error && e.message ? e.message : 'Ocurrió un error inesperado.'); }
    setBusy(false);
  };
  return { busy, error, setError, run };
}
