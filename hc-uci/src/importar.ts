/** Lee una evolución ya escrita (pegada desde el sistema del hospital) y la separa en campos. */
import { Abx, Evolution, Micro, Shift, uid } from './model';
import { parseDx } from './logic';
import { extractValues, parseDate } from './dictado';
import { num, plain } from './util';

const HEADS: [string, string][] = [
  ['dx', 'DIAGNOSTICOS?'], ['antecedentes', 'ANTECEDENTES'], ['problemas', 'PROBLEMAS'], ['subjetivo', 'SUBJETIVO'], ['objetivo', 'OBJETIVO'], ['cardio', 'CARDIOVASCULAR'],
  ['resp', 'RESPIRATORIO'], ['gastro', 'GASTROINTESTINAL'], ['hemato', 'HEMATOLOGICO'], ['infeccioso', 'INFECCIOSO'], ['micro', 'MICROBIOLOGIA(?: RECIENTE)?'], ['abx', 'ANTIBIOTICOS?'],
  ['renal', 'RENAL'], ['metabolico', 'METABOLICO'], ['ext', 'EXTREMIDADES'], ['neuro', 'NEUROLOGICO'], ['dolor', 'ESCALA ANALOGA DE DOLOR'],
  ['eventos', 'PROCEDIMIENTOS, IMAGENES E INTERCONSULTAS'], ['analisis', 'ANALISIS(?: Y PLAN)?'], ['pendientes', 'PENDIENTES'],
];
const D = /\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2})/;

export interface Imported { name: string; doc: string; age: string; date: string; shift: Shift; evo: Partial<Evolution>; found: number }

const tidy = (s: string) => s.replace(/\s*\/\/\s*/g, ' ').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').replace(/(?:\s*[-,;/]\s*)+(?=[.,;]|$)/g, '').replace(/^[\s,.;:/-]+/, '').replace(/\s+([.,;])/g, '$1').replace(/[.,;](?:\s*[.,;])+/g, (m) => (m.includes('.') ? '.' : m[0])).trim();
/** Une las líneas cortadas por ancho; respeta las que empiezan con guion. */
const unwrap = (s: string) => s.replace(/[ \t]*\n(?!\s*(?:-|\n))[ \t]*/g, ' ');

export function importHC(raw: string, today: string): Imported {
  const text = raw.normalize('NFC').replace(/\r/g, '').trim();
  const up = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  const marks = HEADS.flatMap(([id, re]) => [...up.matchAll(new RegExp(`(?:^|\\n)[ \\t]*(${re})[ \\t]*:?(?=[ \\t]|\\n|$|(?<=:))`, 'g'))].filter((m) => /:$/.test(m[0]) || /^\s*(\n|$)/.test(up.slice(m.index! + m[0].length))).map((m) => ({ id, s: m.index!, e: m.index! + m[0].length })));
  marks.sort((a, b) => a.s - b.s);
  const sec: Record<string, string> = {};
  marks.forEach((m, i) => { sec[m.id] = [sec[m.id], text.slice(m.e, marks[i + 1]?.s ?? text.length).trim()].filter(Boolean).join('\n'); });
  const head = text.slice(0, marks[0]?.s ?? 0);
  const who = /^(.*?),?\s*EDAD\s*:?\s*(\d{1,3})/im.exec(head);
  const doc = /C\.?\s?C\.?\s*:?\s*([\d.]+\d)/i.exec(head)?.[1].replace(/\./g, '') ?? '';
  const dm = D.exec(head);
  const date = dm ? parseDate(dm[0], today) : today;

  const values: Record<string, string> = {};
  const take = (id: string, key: string | null, skip: string[] = []) => {
    if (!sec[id]) return '';
    const r = extractValues(unwrap(sec[id]), skip);
    Object.assign(values, r.values);
    const left = tidy(r.left);
    if (key && left) values[key] = left;
    return left;
  };
  const plainText = (id: string, key = id) => { if (sec[id]) values[key] = tidy(unwrap(sec[id])); };
  plainText('antecedentes'); plainText('problemas'); plainText('subjetivo'); plainText('objetivo');
  if (sec.problemas) values.problemas = unwrap(sec.problemas).replace(/\s+/g, ' ').trim();

  const fill = (key: string) => (s: string) => s.replace(/llenado capilar\s*((?:menor|mayor)(?: (?:a|de|que))? )?(\d) segundos?(\.?)/i, (_, a, n, dot) => { values[key] = `${a ? (/menor/i.test(a) ? 'menor a ' : 'mayor a ') : ''}${n} segundos`; return dot; });
  if (sec.cardio) sec.cardio = fill('llenadoC')(unwrap(sec.cardio));
  if (sec.ext) sec.ext = fill('llenadoE')(unwrap(sec.ext));
  take('cardio', 'cardioEx');
  take('resp', 'respEx');
  const drains: Evolution['drains'] = [];
  if (sec.gastro) {
    let g = unwrap(sec.gastro);
    g = g.replace(/-?\s*dren(?:aje)?\s+([\p{L}][\p{L} -]*?)\s*:?\s*(\d+)\s*(?:cc|ml)\w?/giu, (_, n, cc) => { drains.push({ id: uid(), name: n.trim(), cc }); return ''; });
    g = g.replace(/-?\s*([\p{L}][\p{L} ]{2,30}?)\s*:?\s*(?:a\s*)?(\d+)\s*(?:cc|ml)\s*\/\s*h(?:r|ora)?\b/giu, (_, n, cc) => { values.enteral = n.trim(); values.enteralMl = cc; return ''; });
    g = g.replace(/v[ií]a oral\s*:?\s*(\d+)\s*cc\w?/i, (_, cc) => { values.oral = cc; return ''; });
    sec.gastro = g.replace(/\n\s*-?\s*/g, ' ');
    take('gastro', 'gastroEx');
  }
  take('hemato', 'hematoEx');
  const extra = take('infeccioso', null);
  take('renal', 'diuresis');
  take('metabolico', 'metab');
  take('ext', 'extEx');
  take('neuro', 'neuroEx', ['dolor']);
  if (sec.dolor) values.dolor = /\d+/.exec(sec.dolor)?.[0] ?? '';

  const lines = (s = '') => unwrap(s).split('\n').map((l) => l.replace(/^\s*-\s*/, '').trim()).filter(Boolean);
  const micro: Micro[] = lines(sec.micro).map((l) => {
    const d = new RegExp('^' + D.source).exec(l);
    return { id: uid(), date: d ? parseDate(d[0], today) : '', sample: '', result: (d ? l.slice(d[0].length) : l).replace(/^[\s:]+/, '').replace(/\s+/g, ' '), germ: '', sens: '' };
  });
  const abx: Abx[] = (sec.abx ?? '').split('\n').map((l) => l.replace(/^\s*-\s*/, '').trim()).filter(Boolean).map((l) => {
    const ds = [...l.matchAll(new RegExp(D.source, 'g'))].map((m) => parseDate(m[0], today));
    const t = plain(l);
    const name = l.split(/\s*(?:fecha|inici\w*|desde|\d{1,2}[./-]\d|\s-\s|:)/i)[0].trim() || l;
    const status = /suspend/.test(t) ? 'suspendido' : /complet/.test(t) ? 'completado' : ds.length > 1 ? 'finalizado' : 'activo';
    return { id: uid(), name, dose: '', start: ds[0] ?? '', end: status === 'activo' ? '' : ds[1] ?? '', status };
  });

  // el análisis conserva sus párrafos; las firmas son las líneas cortas del final
  const signers: string[] = [];
  const tail = sec.pendientes !== undefined ? 'pendientes' : 'analisis';
  if (sec[tail]) {
    const ls = sec[tail].split('\n');
    while (ls.length) {
      const l = ls.at(-1)!.trim();
      if (l && !(l.length < 90 && !/\.$/.test(l) && !/^-/.test(l) && (/^dra?\b\.?/i.test(l) || /\s-\s.*(resident|medic|cirujan|intensivist|especialist|internist)/.test(plain(l))))) break;
      if (l) signers.unshift(l);
      ls.pop();
    }
    sec[tail] = ls.join('\n').trim();
  }
  if (sec.analisis) values.analisis = sec.analisis.split(/\n\s*\n/).map((x) => unwrap(x).replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n\n');
  // lo que no tiene campo propio no se pierde
  for (const s of [extra, tidy(sec.eventos ?? '')]) if (s) values.analisis = [values.analisis, s].filter(Boolean).join('\n\n');
  const todos = lines(sec.pendientes).map((t) => ({ id: uid(), text: t, done: false }));
  for (const k of Object.keys(values)) if (!values[k]) delete values[k];
  const age = who?.[2] ?? '';
  return {
    name: who?.[1].split('\n').at(-1)!.trim() ?? '', doc, age: num('dolor', age) === null ? '' : age, date, shift: /NOCHE/i.test(head) ? 'NOCHE' : 'DIA', found: marks.length,
    evo: { values, dx: sec.dx ? parseDx(sec.dx) : [], micro, abx, drains, todos, signers },
  };
}
