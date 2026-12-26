/** Un único registro cifrado en IndexedDB, con número de revisión para detectar otra pestaña abierta. */
import { Sealed } from './crypto';

export interface Row { rev: number; sealed: Sealed }
export class ConflictError extends Error {}

let conn: Promise<IDBDatabase> | null = null;
function connect(): Promise<IDBDatabase> {
  conn ??= new Promise((ok, fail) => {
    const r = indexedDB.open('hc-uci', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { conn = null; fail(r.error); };
  });
  return conn;
}

export async function readRow(): Promise<Row | undefined> {
  const db = await connect();
  return new Promise((ok, fail) => {
    const r = db.transaction('kv').objectStore('kv').get('data');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}

export async function writeRow(sealed: Sealed, expected: number): Promise<number> {
  const db = await connect();
  return new Promise((ok, fail) => {
    const tx = db.transaction('kv', 'readwrite');
    const st = tx.objectStore('kv');
    let conflict = false;
    const g = st.get('data');
    g.onsuccess = () => {
      if (((g.result as Row | undefined)?.rev ?? 0) !== expected) { conflict = true; tx.abort(); return; }
      st.put({ rev: expected + 1, sealed }, 'data');
    };
    tx.oncomplete = () => ok(expected + 1);
    tx.onabort = tx.onerror = () => fail(conflict ? new ConflictError('conflicto') : tx.error ?? new Error('No se pudo guardar'));
  });
}
