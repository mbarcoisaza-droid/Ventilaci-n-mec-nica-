/** Diferencia por palabras entre dos textos. */
export interface Piece { t: 'same' | 'add' | 'del'; s: string }

export function diffWords(a: string, b: string): Piece[] {
  const x = a.match(/\s+|\S+/g) ?? [], y = b.match(/\s+|\S+/g) ?? [];
  const out: Piece[] = [];
  const push = (t: Piece['t'], s: string) => { const l = out.at(-1); if (l?.t === t) l.s += s; else out.push({ t, s }); };
  if (x.length * y.length > 4_000_000) return [{ t: 'del', s: a }, { t: 'add', s: b }];
  const L = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { push('same', x[i++]); j++; } else if (L[i + 1][j] >= L[i][j + 1]) push('del', x[i++]); else push('add', y[j++]);
  }
  while (i < x.length) push('del', x[i++]);
  while (j < y.length) push('add', y[j++]);
  return out;
}
