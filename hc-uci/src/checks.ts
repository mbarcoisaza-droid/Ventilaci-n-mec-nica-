/** Alertas de coherencia. Avisan: no bloquean, no diagnostican y no sugieren tratamiento. */
import { Evolution, FIELD, FIELDS, Patient, SectionId } from './model';
import { pendingOf, value } from './logic';
import { affirms, fmtDate, num, plain, show } from './util';

export interface Alert { level: 'revisar' | 'completar'; section: SectionId | 'dx' | 'novedades'; text: string }
type Ranges = Record<string, [number, number]>;

export const rangeOf = (key: string, r: Ranges) => r[key] ?? FIELD[key]?.ref;

/** Término alto / bajo que se busca en el texto para cada variable. */
const TERMS: { key: string; name: string; high?: RegExp; low?: RegExp; highName?: string; lowName?: string }[] = [
  { key: 'na', name: 'Sodio', high: /hipernatremi/, low: /hiponatremi/, highName: 'hipernatremia', lowName: 'hiponatremia' },
  { key: 'k', name: 'Potasio', high: /hiper(k|c)ali?emi|hiperpotasemi/, low: /hipo(k|c)ali?emi|hipopotasemi/, highName: 'hiperkalemia', lowName: 'hipokalemia' },
  { key: 'cl', name: 'Cloro', high: /hipercloremi/, low: /hipocloremi/, highName: 'hipercloremia', lowName: 'hipocloremia' },
  { key: 'plaq', name: 'Plaquetas', high: /trombocitosis/, low: /trombocitopeni|plaquetopeni/, highName: 'trombocitosis', lowName: 'trombocitopenia' },
  { key: 'hb', name: 'Hemoglobina', low: /anemi/, lowName: 'anemia' },
  { key: 'leu', name: 'Leucocitos', high: /leucocitosis/, low: /leucopeni/, highName: 'leucocitosis', lowName: 'leucopenia' },
];
/** Variables que solo se comprueban contra problemas y diagnósticos. */
const LISTED: { key: string; name: string; re: RegExp; side: 'high' | 'low' }[] = [
  { key: 'cr', name: 'Creatinina', re: /renal|creatinin|azoemi|azotemi|nefro/, side: 'high' },
  { key: 'tam', name: 'TA media', re: /choque|shock|hipotens|vasopres/, side: 'low' },
  { key: 'sat', name: 'SatO2', re: /hipoxem|respiratori|sdra|desatura/, side: 'low' },
  { key: 'lactato', name: 'Lactato', re: /lactat|choque|shock|hipoperfus|acidosis/, side: 'high' },
];

const PROCS: [string, RegExp][] = [
  ['traqueostomía', /traqueostomi(?!zad)/], ['intervención subglótica', /subglotic/], ['necrosectomía', /necrosectomi/], ['laparotomía', /laparotomi/],
  ['fibrobroncoscopia', /broncoscopi/], ['toracentesis', /toracentesis/], ['toracostomía', /toracostomi/], ['colecistectomía', /colecistectomi/],
  ['craneotomía', /craneotomi/], ['endoscopia', /endoscopi/], ['intubación', /(?<!ex)intubaci/], ['gastrostomía', /gastrostomi/],
];
const DATE = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/g;

/** Fechas que aparecen en la misma frase que cada procedimiento. */
function procDates(text: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const c of plain(text).split(/\n|;|\.(?=\s|$)/)) {
    const dates = [...c.matchAll(DATE)].map((m) => `${m[3].slice(-2)}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
    if (!dates.length) continue;
    for (const [name, re] of PROCS) if (re.test(c)) out.set(name, new Set([...(out.get(name) ?? []), ...dates]));
  }
  return out;
}
const GERMS = /\b(?:staphylococcus|streptococcus|enterococcus|escherichia|klebsiella|pseudomonas|acinetobacter|enterobacter|serratia|proteus|stenotrophomonas|candida|aspergillus)\s+[a-z]+/gi;
const human = (s: Set<string>) => [...s].map((d) => d.split('-').reverse().join('.')).join(', ');

export function check(p: Patient, e: Evolution, ranges: Ranges = {}): Alert[] {
  const out: Alert[] = [];
  const add = (section: Alert['section'], text: string, level: Alert['level'] = 'revisar') => out.push({ level, section, text });
  const n = (k: string) => num(k, value(e, k));
  const problems = e.values.problemas ?? '';
  const analysis = e.values.analisis ?? '';
  const dx = e.dx.filter((d) => !d.resolved).map((d) => d.text).join('\n');
  const written = `${problems}\n${analysis}`;

  // texto que contradice un dato
  const temp = n('temp');
  const tr = rangeOf('temp', ranges)!;
  if (temp !== null) {
    if (temp <= tr[1] && affirms(written, /\b(febril|fiebre)/)) add('infeccioso', `El texto dice «febril» y la temperatura es ${temp} °C.`);
    if (temp > tr[1] && /\bafebril|\bsin fiebre|\bno febril/.test(plain(written))) add('infeccioso', `El texto dice «afebril» y la temperatura es ${temp} °C.`);
  }
  for (const t of TERMS) {
    const v = n(t.key), r = rangeOf(t.key, ranges);
    if (v === null || !r) continue;
    const sec = FIELD[t.key].section;
    if (t.high && v <= r[1] && affirms(written, t.high)) add(sec, `El texto menciona ${t.highName} y ${t.name.toLowerCase()} es ${show(t.key, value(e, t.key))}.`);
    if (t.low && v >= r[0] && affirms(written, t.low)) add(sec, `El texto menciona ${t.lowName} y ${t.name.toLowerCase()} es ${show(t.key, value(e, t.key))}.`);
    const re = v > r[1] ? t.high : v < r[0] ? t.low : undefined;
    if (re && !affirms(`${problems}\n${dx}`, re)) add('problemas', `${t.name} ${show(t.key, value(e, t.key))} (referencia ${show(t.key, String(r[0]))}–${show(t.key, String(r[1]))}) no figura en problemas ni diagnósticos.`);
  }
  for (const t of LISTED) {
    const v = n(t.key), r = rangeOf(t.key, ranges);
    if (v === null || !r || !(t.side === 'high' ? v > r[1] : v < r[0])) continue;
    if (!affirms(`${problems}\n${dx}`, t.re)) add('problemas', `${t.name} ${show(t.key, value(e, t.key))} está fuera de referencia y no figura en problemas ni diagnósticos.`);
  }

  // antibióticos
  const active = e.abx.filter((a) => a.status === 'activo');
  if (active.length && affirms(analysis, /(complet|finaliz|termin)\w*[^,]{0,40}(antibiotic|antimicrobian)|(antibiotic|antimicrobian)\w*[^,]{0,25}(completad|finalizad|terminad)/))
    add('infeccioso', `El análisis dice que se completó el antibiótico y sigue activo: ${active.map((a) => a.name).join(', ')}.`);
  for (const a of active) if (a.start > e.date) add('infeccioso', `${a.name} tiene fecha de inicio posterior a la evolución.`);

  // llenado capilar
  const fill = (s = '') => plain(s).replace(/<\s*|menor (a|de|que) /, 'menor ').replace(/>\s*|mayor (a|de|que) /, 'mayor ').replace(/\s*(segundos|seg|s)\.?$/, '').trim();
  const c = fill(e.values.llenadoC), x = fill(e.values.llenadoE);
  if (c && x && c !== x) add('extremidades', `Llenado capilar distinto: «${e.values.llenadoC}» en cardiovascular y «${e.values.llenadoE}» en extremidades.`);

  // vía oral
  if ((n('oral') ?? 0) > 0 && /\b(sin|no|pendiente)\b[^.]{0,25}(aval|autoriz)[^.]{0,30}(via )?oral|nada (por )?via oral|\bnvo\b/.test(plain(analysis)))
    add('gastro', `Se registran ${value(e, 'oral')} cc por vía oral y el plan dice que no hay aval.`);

  // gérmenes
  const said = plain(`${analysis}\n${dx}`);
  const seen = new Set<string>();
  for (const m of e.micro)
    for (const g of (m.germ || (m.result.match(GERMS) ?? []).join(',')).split(/[,;+/]| y | e /).map((s) => s.trim()).filter(Boolean)) {
      const w = plain(g).split(/\s+/);
      if (seen.has(w.slice(0, 2).join(' '))) continue;
      seen.add(w.slice(0, 2).join(' '));
      const named = said.includes(w[0].replace(/\.$/, '')) && w[0].length > 3;
      const short = w[1] && w[1].length > 3 && said.includes(w[1]);
      if (!named && !short) add('infeccioso', `${g} (${fmtDate(m.date)}) no se menciona en el análisis ni en los diagnósticos.`);
    }

  // fechas de un mismo procedimiento
  const src: [string, Map<string, Set<string>>][] = [
    ['diagnósticos', procDates(e.dx.map((d) => d.text).join('\n'))],
    ['análisis', procDates(analysis)],
    ['procedimientos', procDates(e.events.map((v) => `${fmtDate(v.date)} ${v.text.replace(/\.\s/g, ', ')}`).join('\n'))],
  ];
  for (const [name] of PROCS)
    for (let i = 0; i < src.length; i++)
      for (let j = i + 1; j < src.length; j++) {
        const a = src[i][1].get(name), b = src[j][1].get(name);
        if (a && b && ![...a].some((d) => b.has(d))) add('dx', `Fecha distinta de ${name}: ${human(a)} en ${src[i][0]} y ${human(b)} en ${src[j][0]}.`);
      }

  // valores improbables o no numéricos
  for (const f of FIELDS) {
    if (f.type !== 'num' && f.type !== 'int') continue;
    const raw = e.values[f.key]?.trim();
    if (!raw) continue;
    const v = num(f.key, raw);
    if (v === null) add(f.section, `${f.label}: «${raw}» no es un número.`);
    else if (f.ok && (v < f.ok[0] || v > f.ok[1])) add(f.section, `${f.label}: ${raw} es un valor improbable. ¿Error de digitación?`);
  }
  const s = n('tas'), d = n('tad'), mean = num('tam', e.values.tam);
  if (s !== null && d !== null && d >= s) add('cardio', 'La TA diastólica es mayor o igual que la sistólica.');
  else if (s !== null && d !== null && mean !== null && (mean < d || mean > s)) add('cardio', 'La TA media no está entre la diastólica y la sistólica.');

  // por completar
  const pend = pendingOf(p).length;
  if (pend) add('novedades', `${pend} ${pend === 1 ? 'novedad' : 'novedades'} sin integrar.`, 'completar');
  for (const k of e.unconfirmed) if (e.values[k]?.trim()) add(FIELD[k].section, `${FIELD[k].label}: copiado del día anterior, sin confirmar.`, 'completar');
  const need: [string, string][] = [['subjetivo', 'subjetivo'], ['fc', 'frecuencia cardiaca'], ['tas', 'tensión arterial'], ['fr', 'frecuencia respiratoria'], ['sat', 'SatO2'], ['temp', 'temperatura'], ['bal', 'balance'], ['dolor', 'dolor'], ['analisis', 'análisis y plan']];
  for (const [k, name] of need) if (!value(e, k)) add(FIELD[k].section, `Falta ${name}.`, 'completar');
  if (!e.dx.length) add('dx', 'No hay diagnósticos.', 'completar');
  for (const dr of e.drains) if (!dr.cc.trim()) add('gastro', `Falta el volumen del dren ${dr.name}.`, 'completar');
  if (!e.signers.length) add('analisis', 'Faltan las firmas.', 'completar');
  return out;
}
