/** Fechas, números y normalización de texto. */
import { FIELD } from './model';

const p2 = (n: number) => String(n).padStart(2, '0');
/** Fecha y hora local AAAA-MM-DDTHH:mm. */
export const nowLocal = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
export const today = () => nowLocal().slice(0, 10);

/** AAAA-MM-DD → DD.MM.AAAA */
export const fmtDate = (iso?: string) => (iso && /^\d{4}-\d\d-\d\d/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso ?? '');
export const fmtDateTime = (iso?: string) => (iso ? `${fmtDate(iso)} ${iso.slice(11, 16)}`.trim() : '');

export function dayDiff(from: string, to: string): number {
  const u = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((u(to) - u(from)) / 86400000);
}

/** «1 día», «12 días»: el día de ingreso cuenta como el primero. */
export const stay = (admitted: string, at: string) => { const n = Math.max(0, dayDiff(admitted, at)) + 1; return `${n} ${n === 1 ? 'día' : 'días'} en UCI`; };

export function ageAt(birth: string, at: string): number | null {
  if (!birth || !at) return null;
  const a = +at.slice(0, 4) - +birth.slice(0, 4) - (at.slice(5, 10) < birth.slice(5, 10) ? 1 : 0);
  return a >= 0 && a < 130 ? a : null;
}

/**
 * Número a partir de lo digitado. Acepta coma decimal; en los campos «int»
 * (plaquetas, leucocitos) 363.000 son trescientos sesenta y tres mil.
 */
export function num(key: string, raw?: string): number | null {
  let s = (raw ?? '').trim().replace(/\s/g, '');
  if (!s) return null;
  if (FIELD[key]?.type === 'int' && /^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  s = s.replace(',', '.');
  if (!/^[+-]?\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  if (key === 'fio2' && n > 1 && n >= 21) return Math.round(n) / 100;
  return n;
}

export function show(key: string, raw?: string): string {
  const s = (raw ?? '').trim();
  const n = num(key, s);
  if (n === null) return s;
  if (FIELD[key]?.type === 'int') return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (key === 'fio2') return n.toFixed(2);
  return s.replace(',', '.');
}

export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const NEG = /\b(sin|no|niega|nunca|ni|descarta\w*|ausencia de)\b[^,;]{0,30}$/;
/** ¿El texto afirma el término? Ignora las menciones negadas o resueltas en la misma frase. */
export function affirms(text: string, re: RegExp): boolean {
  return plain(text)
    .split(/[.;\n/]+(?!\d)/)
    .some((c) => {
      const m = re.exec(c);
      return !!m && !NEG.test(c.slice(0, m.index)) && !/^\w*\s+(ya\s+)?(resuelt|corregid)/.test(c.slice(m.index + m[0].length));
    });
}

export const endDot = (s: string) => {
  const t = s.trim();
  return !t || /[.!?:]$/.test(t) ? t : t + '.';
};

/** Identificador estable a partir de un texto, sin dos puntos. */
export const normalizeKey = (s: string) => plain(s).replace(/[^a-z0-9]+/g, '-');
