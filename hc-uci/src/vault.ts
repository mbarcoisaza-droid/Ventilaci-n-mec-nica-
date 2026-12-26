/** Estado de la app: descifrado solo en memoria y guardado cifrado tras cada cambio. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppData, emptyData } from './model';
import { deriveKey, isSealed, Key, open, seal, Sealed } from './crypto';
import { ConflictError, readRow, writeRow } from './db';

export const LOCK_MS = 10 * 60 * 1000;
type Status = 'cargando' | 'nuevo' | 'bloqueado' | 'abierto' | 'sin-soporte';
export type SaveState = 'guardado' | 'guardando' | 'error' | 'conflicto';

const valid = (d: AppData) => d?.version === 1 && Array.isArray(d.patients) && Array.isArray(d.professionals) && !!d.settings;

export function useVault() {
  const [status, setStatus] = useState<Status>('cargando');
  const [data, setData] = useState<AppData | null>(null);
  const [save, setSave] = useState<SaveState>('guardado');
  const key = useRef<Key | null>(null);
  const rev = useRef(0);
  const latest = useRef<AppData | null>(null);
  const dirty = useRef(false);
  const running = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    if (!globalThis.crypto?.subtle || !globalThis.indexedDB) { setStatus('sin-soporte'); return; }
    readRow().then((r) => setStatus(r ? 'bloqueado' : 'nuevo'), () => setStatus('sin-soporte'));
  }, []);

  /** Guarda en serie hasta que no queden cambios. Devuelve false si falló. */
  const flush = useCallback((): Promise<boolean> => {
    running.current ??= (async () => {
      try {
        while (dirty.current && key.current && latest.current) {
          dirty.current = false;
          setSave('guardando');
          try {
            rev.current = await writeRow(await seal(key.current, latest.current), rev.current);
          } catch (e) {
            dirty.current = true;
            setSave(e instanceof ConflictError ? 'conflicto' : 'error');
            return false;
          }
        }
        setSave('guardado');
        return true;
      } finally {
        running.current = null;
      }
    })();
    return running.current;
  }, []);

  const put = useCallback((d: AppData) => {
    latest.current = d;
    dirty.current = true;
    setData(d);
    void flush();
  }, [flush]);

  const update = useCallback((fn: (d: AppData) => AppData) => {
    if (!latest.current) return;
    const next = fn(latest.current);
    if (next !== latest.current) put(next);
  }, [put]);

  const enter = (d: AppData, k: Key, r: number) => {
    key.current = k;
    rev.current = r;
    latest.current = d;
    dirty.current = false;
    setData(d);
    setSave('guardado');
    setStatus('abierto');
    void navigator.storage?.persist?.().catch(() => false);
  };

  const create = async (password: string) => {
    const k = await deriveKey(password);
    const d = emptyData();
    enter(d, k, await writeRow(await seal(k, d), 0));
  };

  const unlock = async (password: string) => {
    const row = await readRow();
    if (!row) { setStatus('nuevo'); return; }
    let r;
    try { r = await open<AppData>(row.sealed, password); } catch { throw new Error('Contraseña incorrecta.'); }
    enter(r.value, r.key, row.rev);
  };

  const lock = useCallback(async (force = false) => {
    if (!(await flush()) && !force) return false;
    key.current = null;
    latest.current = null;
    dirty.current = false;
    setData(null);
    setStatus('bloqueado');
    return true;
  }, [flush]);

  const readBackup = async (file: File, password: string): Promise<{ data: AppData; key: Key }> => {
    let s: unknown;
    try { s = JSON.parse(await file.text()); } catch { throw new Error('El archivo no es una copia de seguridad de HC UCI.'); }
    if (!isSealed(s)) throw new Error('El archivo no es una copia de seguridad de HC UCI.');
    let r;
    try { r = await open<AppData>(s, password); } catch { throw new Error('La contraseña no corresponde a esta copia.'); }
    if (!valid(r.value)) throw new Error('La copia está incompleta o es de otra versión.');
    return { data: r.value, key: r.key };
  };

  const restoreNew = async (file: File, password: string) => {
    const b = await readBackup(file, password);
    enter(b.data, b.key, await writeRow(await seal(b.key, b.data), 0));
  };

  const backup = async (): Promise<Sealed> => seal(key.current!, latest.current);

  const changePassword = async (current: string, next: string) => {
    if (!(await flush())) throw new Error('Hay cambios sin guardar.');
    const row = await readRow();
    try { await open(row!.sealed, current); } catch { throw new Error('La contraseña actual no es correcta.'); }
    key.current = await deriveKey(next);
    dirty.current = true;
    if (!(await flush())) throw new Error('No se pudo guardar con la nueva contraseña.');
  };

  // bloqueo por inactividad; también al volver a la pestaña después del límite
  useEffect(() => {
    if (status !== 'abierto') return;
    let last = Date.now();
    const touch = () => { if (Date.now() - last < LOCK_MS) last = Date.now(); };
    const test = () => { if (Date.now() - last >= LOCK_MS) void lock(); };
    const vis = () => { if (document.visibilityState === 'hidden') void flush(); else test(); };
    const t = setInterval(test, 5000);
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    window.addEventListener('hc-activity', touch);
    document.addEventListener('visibilitychange', vis);
    const leave = (e: BeforeUnloadEvent) => { if (dirty.current || running.current) e.preventDefault(); };
    window.addEventListener('beforeunload', leave);
    return () => {
      clearInterval(t);
      evs.forEach((e) => window.removeEventListener(e, touch));
      window.removeEventListener('hc-activity', touch);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('beforeunload', leave);
    };
  }, [status, lock, flush]);

  return { status, data, save, update, put, create, unlock, lock, retry: flush, backup, readBackup, restoreNew, changePassword };
}
export type Vault = ReturnType<typeof useVault>;
