/**
 * Convierte lo dictado en datos de la HC. Reglas fijas, sin servicios externos.
 * Nada se descarta: lo que no se reconoce vuelve en `rest` para que el médico decida.
 */
import { Evolution, FIELD, NovKind, SectionId } from './model';
import { plain } from './util';

// ───────────── Números hablados ─────────────
const ONES: Record<string, number> = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 };
const TEENS: Record<string, number> = { diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29 };
const TENS: Record<string, number> = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const HUNDREDS: Record<string, number> = { cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 };

/** «ciento treinta y tres» → 133. Conserva intacto lo demás. */
function wordsToDigits(text: string): string {
  const tk = text.match(/[\p{L}]+|[^\p{L}]+/gu) ?? [];
  const w = tk.map((t) => plain(t));
  const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
  const gap = (i: number) => /^\s+$/.test(tk[i] ?? '');
  let out = '';
  /** número menor de mil a partir de i: [valor, siguiente] */
  const small = (i: number): [number, number] | null => {
    let v = 0, j = i, any = false;
    if (own(HUNDREDS, w[j])) { v = HUNDREDS[w[j]]; any = true; j++; if (!(gap(j) && (own(TENS, w[j + 1]) || own(TEENS, w[j + 1]) || (own(ONES, w[j + 1]) && ONES[w[j + 1]] > 0)))) return [v, j]; j++; }
    if (own(TEENS, w[j])) return [v + TEENS[w[j]], j + 1];
    if (own(TENS, w[j])) {
      v += TENS[w[j]]; j++;
      if (gap(j) && w[j + 1] === 'y' && gap(j + 2) && own(ONES, w[j + 3]) && ONES[w[j + 3]] > 0) return [v + ONES[w[j + 3]], j + 4];
      return [v, j];
    }
    if (own(ONES, w[j])) return [v + ONES[w[j]], j + 1];
    return any ? [v, j] : null;
  };
  for (let i = 0; i < tk.length; ) {
    // «un», «una» y «uno» sueltos suelen ser artículos, salvo después de «punto» o «coma»
    const article = ['un', 'una', 'uno'].includes(w[i]) && !/(punto|coma)\s+$/.test(plain(out)) && !/\d\s+$/.test(out);
    const n = article ? null : small(i);
    if (!n) { out += tk[i++]; continue; }
    out += n[0];
    i = n[1];
  }
  return out;
}

export function normalize(raw: string): string {
  let t = wordsToDigits(raw.normalize('NFC').replace(/\s+por ciento(?![\p{L}])/giu, '%'));
  const r = (re: RegExp, s: string | ((...a: string[]) => string)) => { t = t.replace(re, s as string); };
  r(/\b(\d{1,3})\s+mil(?:\s+(\d{1,3})\b)?(?!\s*(?:punto|coma)\s+\d)/gi, (_, a, b) => String(+a * 1000 + +(b ?? 0)));
  r(/(^|\s)mil\s+(\d{1,3})\b/gi, (_, a, b) => a + String(1000 + +b));
  r(/(\d+)\s+(?:punto|coma)\s+0\s+(\d)\b/gi, '$1.0$2');
  r(/(\d+)\s+(?:punto|coma)\s+(\d+)/gi, '$1.$2');
  r(/\b(3\d|4[0-2])\s+con\s+(\d)\b/gi, '$1.$2');
  r(/(^|\s)menos\s+(?=\d)/gi, '$1-');
  r(/\s*\bpunto y aparte\b\s*|\s*\bpunto aparte\b\s*|\s*\bnueva l[ií]nea\b\s*/gi, '\n');
  r(/\s+punto y coma\b/gi, ';');
  r(/\s+punto(?: seguido)?(?=\s|$)/gi, '.');
  r(/\s+coma(?=\s|$)/gi, ',');
  r(/\s+dos puntos(?=\s|$)|\s+2 puntos(?=\s|$)/gi, ':');
  return t;
}

// ───────────── Fechas ─────────────
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DATE = `(?:\\d{1,2}[./-]\\d{1,2}(?:[./-](?:\\d{4}|\\d{2}))?|\\d{1,2} de (?:${MONTHS.join('|')})(?: (?:de|del) \\d{4})?|ayer|hoy)`;

export function parseDate(s: string, today: string): string {
  const t = plain(s).trim();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (t === 'hoy') return today;
  if (t === 'ayer') return iso(new Date(Date.parse(today + 'T12:00Z') - 86400000));
  const a = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}|\d{2}))?$/.exec(t);
  const b = /^(\d{1,2}) de ([a-z]+)(?: (?:de|del) (\d{4}))?$/.exec(t);
  const d = a ? +a[1] : b ? +b[1] : 0, m = a ? +a[2] : b ? MONTHS.indexOf(b[2]) + 1 : 0, y = (a ?? b)?.[3];
  if (d < 1 || d > 31 || m < 1 || m > 12) return today;
  const mk = (yy: number) => `${yy}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (y) return mk(y.length === 2 ? 2000 + +y : +y);
  const same = mk(+today.slice(0, 4));
  return same > today ? mk(+today.slice(0, 4) - 1) : same;
}

// ───────────── Reglas ─────────────
const NUM = '[+-]?\\d+(?:[.,]\\d+)*';
const LINK = '(?:\\s*(?:[:=]|\\b(?:de|del|en|es|esta|fue|a|al|con|hoy)\\b)|,(?=\\s))*\\s*';
const UNIT = '(?:\\s*/?\\s*(?:%|mmhg|mm de mercurio|milimetros de mercurio|lpm|latidos(?: por minuto)?|rpm|respiraciones(?: por minuto)?|grados(?: centigrados)?|°\\s?c|cc\\s?/\\s?h(?:r|ora)?|ml\\s?/\\s?h(?:r|ora)?|(?:cc|ml|centimetros(?: cubicos)?|mililitros)(?: por hora)?|mg\\s?/\\s?dl|miligramos(?: por decilitro)?|gr?\\s?/\\s?dl|gramos(?: por decilitro)?|meq\\s?/\\s?l|mmol\\s?/\\s?l|miliequivalentes(?: por litro)?|cmh2o|centimetros de agua)(?![a-z]))?';

/** etiqueta hablada → campo numérico (sin acentos; el orden resuelve las coincidencias) */
const VALUES: [string, string][] = [
  ['tam', '(?:tension|presion)(?: arterial)? media|tam|pam|media'],
  ['fc', 'frecuencia cardiaca|fc|pulso'],
  ['fr', 'frecuencia respiratoria|fr'],
  ['sat', 'saturacion(?: de oxigeno)?|saturando|satura|sat(?:\\s?o\\s?2)?|sp\\s?o\\s?2|oximetria'],
  ['fio2', 'fi\\s?o\\s?2|fraccion inspirada(?: de oxigeno)?'],
  ['peep', 'peep|pip'],
  ['ps', 'presion (?:de )?soporte|ps'],
  ['vt', 'volumen (?:corriente|tidal)|vcte|vte|vt|vc'],
  ['ph', 'ph'],
  ['pco2', 'pa?\\s?co\\s?2'],
  ['pao2', 'pa?\\s?o\\s?2'],
  ['hco3', 'bicarbonato|hco\\s?3'],
  ['lactato', 'lactato|acido lactico'],
  ['oral', '(?:tolera |ingesta )?via oral|vo'],
  ['hb', 'hemoglobina|hb'],
  ['hto', 'hematocrito|hto'],
  ['plaq', 'plaquetas'],
  ['temp', 'temperatura|temp|tº|t°'],
  ['leu', 'leucocitos|globulos blancos'],
  ['neu', 'neutrofilos'],
  ['lin', 'linfocitos'],
  ['pcr', 'proteina c reactiva|pcr'],
  ['na', 'sodio|na'],
  ['cl', 'cloro|cl'],
  ['k', 'potasio|k'],
  ['bun', 'nitrogeno ureico|bun'],
  ['cr', 'creatinina|cr'],
  ['rass', 'rass|ras'],
];
const ABX = 'amikacina|amoxicilina(?: clavulanato)?|ampicilina(?:[ /-]sulbactam)?|anfotericina(?: b)?|anidulafungina|azitromicina|aztreonam|caspofungina|cefazolina|cefepime|cefepima|cefalexina|cefotaxima|ceftazidima(?:[ /-]avibactam)?|ceftriaxona|ceftolozano(?:[ /-]tazobactam)?|ciprofloxacina|claritromicina|clindamicina|colistina|dalbavancina|daptomicina|doripenem|doxiciclina|ertapenem|fluconazol|fosfomicina|gentamicina|imipenem|isavuconazol|levofloxacina|linezolid|meropenem|metronidazol|micafungina|moxifloxacina|oxacilina|penicilina|piperacilina(?:[ /-]?tazobactam)?|polimixina(?: b)?|rifampicina|teicoplanina|tigeciclina|trimetoprim(?:[ /-]?sulfametoxazol)?|vancomicina|voriconazol|aciclovir|ganciclovir|oseltamivir';
const MODES: [string, string][] = [
  ['Presión Soporte', '(?:ventilacion (?:con|por|en) )?presion (?:de )?soporte|psv'],
  ['Presión Control', 'presion (?:control|controlada)|pcv'],
  ['Volumen Control', 'volumen (?:control|controlado)|vcv'],
  ['SIMV', 'simv'],
  ['Máscara por traqueostomía', 'mascara (?:por|de|en) traqueostomia'],
  ['Cánula de alto flujo', '(?:canula (?:nasal )?de )?alto flujo'],
  ['Cánula nasal', 'canula nasal|gafas nasales'],
  ['Ventilación no invasiva', 'ventilacion no invasiva|vni|bipap|cpap'],
  ['Aire ambiente', 'aire ambiente|al ambiente'],
];
const IMAGES = 'radiografias?|rayos x|rx|tomografias?|tac|angiotac|ecografias?|ecocardiogramas?|resonancias?|doppler|electrocardiogramas?|ekg';
const PROCS = 'procedimiento|se realiz[oa]|se realizaron|fibrobroncoscopia|broncoscopia|endoscopia|colonoscopia|toracentesis|paracentesis|necrosectomia|laparotomia|lavado quirurgico|cambio de canula|cambio de cateter|hemodialisis|extubacion|intubacion|decanulacion';

interface Section { key: string | null; free?: boolean; keep?: boolean; re: string }
const SECTIONS: Section[] = [
  { key: 'subjetivo', free: true, re: 'subjetivo|subjetiva' },
  { key: 'analisis', free: true, re: 'analisis(?: y plan)?|concepto|plan' },
  { key: 'antecedentes', free: true, re: 'antecedentes?' },
  { key: 'problemas', free: true, re: 'problemas?(?: nuevos?| activos?)?' },
  { key: 'objetivo', re: 'objetivo|estado general' },
  { key: 'cardioEx', re: '(?:examen |sistema )?(?:cardiovascular|cardiaco)' },
  { key: 'respEx', re: '(?:examen |sistema )?(?:respiratorio|pulmonar)' },
  { key: 'gastroEx', re: '(?:examen |sistema )?(?:gastrointestinal|abdominal)' },
  { key: 'gastroEx', keep: true, re: 'abdomen' },
  { key: 'hematoEx', re: 'hematologico' },
  { key: 'extEx', re: 'extremidades(?: y piel)?|piel' },
  { key: 'neuroEx', re: '(?:examen |estado )?neurologico' },
  { key: 'metab', re: 'metabolico' },
  { key: 'diuresis', re: 'diuresis' },
  { key: null, re: 'signos vitales|signos|(?:examenes de )?laboratorios?|paraclinicos|examenes(?: nuevos)?|ventilacion|parametros ventilatorios|gases(?: arteriales)?|examen fisico|novedades|infeccioso|renal|balances?|drenes|cultivos|antibioticos?|imagenes' },
];

/** Frase suelta → campo de examen, según sus palabras. */
const CLASSIFY: [string, RegExp][] = [
  ['subjetivo', /\brefiere|manifiesta|concilio el sueno|conciliar el sueno/],
  ['respEx', /murmullo|sobreagregad|estertor|crepit|sibilanc|roncus|secrecion|hipoventila/],
  ['gastroEx', /abdom|peritone|deposicion|peristal|nausea|vomito|emesis|distendid|distension/],
  ['neuroEx', /\balerta|glasgow|pupila|deficit neurol|orientad|deliri|somnolien|obedece|despertable|agitad/],
  ['extEx', /edema|pulsos|ulcera|extremidad|curacion/],
  ['hematoEx', /sangrad|equimosis|petequia/],
  ['metab', /insulina|dextrosa/],
  ['cardioEx', /ruidos cardiacos|soplo|vasopresor|vasoactiv|hemodinamic|arritmi/],
];

export interface Item { id: string; kind: NovKind; title: string; data: Record<string, string> }
export interface Parsed { items: Item[]; rest: string[] }

const B = '(?<![a-z0-9])';
const E = '(?![a-z0-9])';
type Hit = { s: number; e: number; k: 'value' | 'section' | 'tail'; run: (tail: string) => boolean | void; sec?: Section; stop?: boolean };

const clean = (s: string) => s.replace(/\s*\n\s*/g, ' ').replace(/^[\s,.;:/-]+(?!\d)|^[\s,.;:/]+/, '').replace(/[\s,;:/-]+$/, '').replace(/^(?:y|e|con)\s+(?=\S)/i, '').replace(/\s+/g, ' ').trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cleanNum = (s: string) => s.replace(/^\+/, '');

/** Reconoce los valores con etiqueta. Lo comparten el dictado y la importación de una HC. */
function valueHits(text: string, set: (k: string, v: string) => void): Hit[] {
  const p = plain(text);
  const hits: Hit[] = [];
  const each = (src: string, fn: (m: RegExpExecArray) => (() => boolean | void) | null, k: Hit['k'] = 'value') => {
    for (const m of p.matchAll(new RegExp(src, 'g'))) { const run = fn(m as RegExpExecArray); if (run) hits.push({ s: m.index!, e: m.index! + m[0].length, k, run }); }
  };
  each(`${B}(?:(?:tension|presion)(?: arterial)?|ta|pa)${LINK}(\\d{2,3})\\s*(?:/|sobre|con|\\s)\\s*(\\d{2,3})${E}${UNIT}`, (m) => () => { set('tas', m[1]); set('tad', m[2]); });
  for (const [key, label] of VALUES) each(`${B}(?:${label})${E}${LINK}(${NUM})${UNIT}`, (m) => () => set(key, cleanNum(m[1])));
  // balance con signo hablado antes o después
  each(`${B}(balance(?: hidrico)?(?: acumulado)?|acumulado)(?: (?:de |en )?(?:las )?(?:ultimas )?24 ?h(?:oras)?)?${LINK}(negativo|positivo)?${LINK}(${NUM})${UNIT}(?:\\s*(negativo|positivo))?`, (m) => () => {
    const neg = m[2] === 'negativo' || m[4] === 'negativo';
    const v = cleanNum(m[3]).replace(/^(\d{1,3})[.,](\d{3})$/, '$1$2');
    set(/acumulado/.test(m[1]) ? 'balAc' : 'bal', neg && !v.startsWith('-') ? `-${v}` : v);
  });
  each(`${B}(?:glucometrias?|glicemias?|glucosas?|glucemias?)${LINK}(\\d{2,3}(?:(?:\\s*[-,/]\\s*|\\s+y\\s+|\\s+)\\d{2,3}${E})*)${UNIT}`, (m) => () => set('gluco', m[1].match(/\d+/g)!.join('-')));
  each(`${B}(?:escala (?:analoga|visual)(?: analoga)? (?:de|del) dolor|dolor|eva)${LINK}(\\d{1,2})(?:\\s*(?:/|de|sobre)\\s*10)?${E}(?!\\s*(?:dias|horas))`, (m) => () => set('dolor', m[1]));
  each(`${B}cam(?:[ -]?icu)?${LINK}(negativo|positivo|no valorable)`, (m) => () => set('cam', cap(m[1])));
  for (const [name, re] of MODES) each(`${B}(?:modo(?: ventilatorio)?${LINK}(?:${re})|${['Presión Soporte', 'Presión Control', 'Volumen Control'].includes(name) ? '(?:ventilacion mecanica |ventilado )(?:en |con )' : ''}(?:${re}))${E}(?:${LINK}(\\d{1,2})${E}(?!\\s*[./]\\d))?`, (m) => () => {
    const ps = name === 'Presión Soporte';
    const lt = /canula|flujo|mascara/i.test(name) && m[1];
    set('modo', lt ? `${name} a ${m[1]} litros por minuto` : name);
    if (ps && m[1]) set('ps', m[1]);
  });
  each(`${B}ritmo (sinusal|de fibrilacion auricular|de marcapasos)(?: en visoscopio)?`, (m) => () => set('ritmo', cap(text.slice(m.index, m.index + m[0].length))));
  each(`${B}(?:noradrenalina|norepinefrina|vasopresina|dobutamina|adrenalina|dopamina|milrinone|levosimendan)${LINK}${NUM}[^,;\\n.]*(?:\\.\\d+[^,;\\n.]*)*`, (m) => () => set('vaso', cap(clean(text.slice(m.index, m.index + m[0].length)))));
  return hits;
}

export function parseDictation(raw: string, evo: Evolution, today: string): Parsed {
  const text = normalize(raw);
  const p = plain(text);
  const items: Item[] = [];
  const rest: string[] = [];
  const values: Record<string, string> = {};
  const texts = new Map<string, string[]>();
  let ctx: Section | null = null;
  let filled = false;
  let seq = 0;
  const push = (kind: NovKind, title: string, data: Record<string, string>) => { items.push({ id: `${kind}-${seq++}`, kind, title, data }); };
  const set = (k: string, v: string) => { delete values[k]; values[k] = v; };
  const put = (key: string, s: string) => { texts.set(key, [...(texts.get(key) ?? []), s]); };

  const hits = valueHits(text, set);
  const tail = (src: string, run: (tail: string, m: RegExpExecArray) => boolean | void, prio?: boolean) => {
    for (const m of p.matchAll(new RegExp(`${B}(?:${src})`, 'g'))) hits.push({ s: m.index!, e: m.index! + m[0].length, k: 'tail', stop: prio, run: (t) => run(t, m as RegExpExecArray) });
  };
  // llenado capilar: pertenece al sistema que se esté dictando
  for (const m of p.matchAll(new RegExp(`${B}llenado capilar${LINK}((?:menor|mayor)(?: (?:a|de|que))? ?|<|>)?\\s*(\\d)\\s*(?:segundos?|seg|s)?${E}`, 'g')))
    hits.push({ s: m.index!, e: m.index! + m[0].length, k: 'value', run: () => set(ctx?.key === 'extEx' ? 'llenadoE' : 'llenadoC', `${/menor|</.test(m[1] ?? '') ? 'menor a ' : /mayor|>/.test(m[1] ?? '') ? 'mayor a ' : ''}${m[2]} segundos`) });
  // drenes
  for (const m of p.matchAll(new RegExp(`${B}(?:dren(?:aje|es)?)(?: del?)?((?: (?!de |con |en )[a-z-]+){0,3}?)${LINK}(\\d+(?:[.,]\\d+)?)${UNIT}`, 'g')))
    hits.push({ s: m.index!, e: m.index! + m[0].length, k: 'value', run: () => {
      const said = text.slice(m.index! + m[0].indexOf(m[1]), m.index! + m[0].indexOf(m[1]) + m[1].length).trim();
      const old = said ? evo.drains.find((d) => plain(d.name).split(/[\s-]+/).some((w) => w.length > 2 && plain(said).split(/[\s-]+/).includes(w))) : evo.drains.length === 1 ? evo.drains[0] : undefined;
      push('dren', 'Dren', { name: old?.name ?? (cap(said) || 'Sin nombre'), cc: m[2] });
    } });
  // nutrición enteral
  for (const m of p.matchAll(new RegExp(`${B}(?:nutricion(?: enteral)?|enteral|formula)((?: (?!a |de |en )[a-z]+){0,3}?)${LINK}(\\d+)${UNIT}`, 'g')))
    hits.push({ s: m.index!, e: m.index! + m[0].length, k: 'value', run: () => { if (m[1].trim()) set('enteral', cap(m[1].trim())); set('enteralMl', m[2]); } });

  // antibióticos
  const V = '(?:se |ya |hoy )*';
  tail(`${V}(?:inici\\w*|comienza|empieza)(?: (?:con|de|manejo|antibiotico|tratamiento|cubrimiento))* (${ABX})${E}`, (t, m) => { push('abx', 'Antibiótico', { action: 'iniciar', name: cap(m[1]), ...dose(t) }); }, true);
  for (const [re, action] of [['suspend\\w*|se retira|retirar', 'suspender'], ['complet\\w*|finaliz\\w*|termin\\w*', 'completar']] as const)
    tail(`${V}(?:${re})(?: (?:con|de|del|el|la|manejo|antibiotico|tratamiento|ciclo|pauta|esquema|\\d+ dias))* (${ABX})${E}`, (t, m) => {
      const old = evo.abx.find((a) => a.status === 'activo' && plain(a.name).split(/[ /-]/)[0] === m[1].split(/[ /-]/)[0]);
      push('abx', 'Antibiótico', { action, name: old?.name ?? cap(m[1]), ...(old ? { target: old.id } : {}), date: dose(t).date });
    }, true);
  const dose = (t: string) => {
    const d = new RegExp(DATE).exec(plain(t));
    const left = clean(d ? t.replace(new RegExp(`\\s*(?:el |desde el |desde )?${d[0].replace(/[.]/g, '\\.')}`, 'i'), '') : t);
    return { ...(left ? { dose: left } : {}), date: d ? parseDate(d[0], today) : today };
  };

  // cultivos
  tail(`(hemocultivos?(?: 1 y 2)?|urocultivos?|coprocultivos?|(?:cultivos?|lavado)(?: [a-z]+){1,5}?)(?:,? (?:del?|tomados? el) (${DATE}))?[,: ]*(?:(?:fue|es|son|resultado|reporta\\w*|con)\\s+)*(negativos?|positivos?|en proceso|crecimiento|aislamiento|pendientes?)${E}`, (t, m) => {
    const res = /negativ|positiv/.test(m[3]) ? cap(m[3]) : /proceso|pendiente/.test(m[3]) ? 'En proceso' : 'Positivo';
    const s = /\b(?:multi)?(?:sensible|resistente)|\bkpc\b|\bblee\b/i.exec(t);
    const germ = clean((s ? t.slice(0, s.index) : t).replace(/^[\s,:]*(?:para|de|a|con)\s+/i, ''));
    push('cultivo', 'Cultivo', { date: m[2] ? parseDate(m[2], today) : today, sample: cap(text.slice(m.index, m.index + m[1].length)), result: res, ...(germ ? { germ: cap(germ) } : {}), ...(s ? { sens: clean(t.slice(s.index)) } : {}) });
  }, true);

  // diagnósticos
  tail(`(?:diagnosticos? resueltos?|resolver diagnostico)[: ]*`, (t) => {
    const words = plain(t).split(/\W+/).filter((w) => w.length > 4);
    const best = evo.dx.map((d) => ({ d, n: words.filter((w) => plain(d.text).includes(w)).length })).sort((a, b) => b.n - a.n)[0];
    if (!best?.n) return false;
    push('dx', 'Diagnóstico', { action: 'resolver', target: best.d.id, name: best.d.text });
  }, true);
  tail(`(?:(?:agregar|nuevo|se agrega) diagnostico|diagnosticos? nuevos?|diagnosticos?)(?: (?:de|nuevo))?[: ]+`, (t) => { if (!clean(t)) return false; push('dx', 'Diagnóstico', { action: 'agregar', text: cap(clean(t)) }); }, true);

  // imágenes, procedimientos, interconsultas y pendientes
  const ev = (kind: string, drop = false) => (t: string, m: RegExpExecArray) => {
    const head = drop ? '' : text.slice(m.index, m.index + m[0].length);
    const d = new RegExp(`^\\s*,?\\s*(?:de|del|el)? ?(${DATE})`).exec(plain(t));
    const body = clean(head + (d ? t.slice(d[0].length) : t));
    if (!body) return false;
    push('evento', kind, { kind, date: d ? parseDate(d[1], today) : today, text: cap(body) });
  };
  tail(`(?:${IMAGES})${E}`, ev('Imagen'), true);
  tail(`(?:${PROCS.replace('procedimiento|', '')})${E}`, ev('Procedimiento'), true);
  tail(`procedimientos?${E}[: ]*`, ev('Procedimiento', true), true);
  tail(`(?:interconsulta|valorado por|valoracion por|concepto de)${E}`, ev('Interconsulta'), true);
  tail(`(?:queda |quedan )?pendientes?${E}[: ]*`, (t) => { if (!clean(t)) return false; push('pendiente', 'Pendiente', { text: cap(clean(t)) }); }, true);

  for (const sec of SECTIONS) for (const m of p.matchAll(new RegExp(`${B}(?:${sec.re})${E}`, 'g'))) hits.push({ s: m.index!, e: m.index! + (sec.keep ? 0 : m[0].length), k: 'section', sec, run: () => {} });

  /** Texto suelto entre dos datos reconocidos. */
  const flush = (a: number, b: number) => {
    let s = text.slice(a, b);
    if (ctx?.free) { const c = clean(s); if (c) put(ctx.key!, c); return; }
    if (ctx?.key) {
      // un examen termina en la pausa: la frase siguiente se clasifica por su contenido
      const lead = /^\s*/.exec(s)![0].length;
      if (lead && filled && s.slice(0, lead).includes('\n')) ctx = null;
      else {
        const cut = s.indexOf('\n', lead);
        const c = clean(cut < 0 ? s : s.slice(0, cut));
        if (c) { put(ctx.key, c); filled = true; }
        if (cut < 0) return;
        if (filled) ctx = null;
        s = s.slice(cut);
      }
    }
    let last: string | null = null;
    for (const sentence of s.split(/[;\n]|\.(?!\d)/)) {
      const groups: { key: string | null; s: string }[] = [];
      for (const part of sentence.split(/,(?!\d)/)) {
        const c = clean(part);
        if (!c || /^(?:y|e|con|de|en|a|al|el|la|paciente|hoy|cc|ml)$/i.test(c)) continue;
        const key: string | null = CLASSIFY.find(([, re]) => re.test(plain(c)))?.[0] ?? last;
        const g = groups.at(-1);
        if (g && g.key === key) g.s += `, ${c}`; else groups.push({ key, s: c });
        last = key;
      }
      for (const g of groups) if (g.key) put(g.key, g.s); else rest.push(g.s);
      last = null;
    }
  };

  const order = { value: 0, tail: 1, section: 2 };
  hits.sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s) || order[a.k] - order[b.k]);
  let pos = 0;
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (h.s < pos) continue;
    const gap = text.slice(pos, h.s);
    const line = /(^|\n)\s*$/.test(text.slice(0, h.s));
    const colon = h.k === 'section' && /^\s*:/.test(text.slice(h.e));
    // en subjetivo o análisis todo es texto hasta una pausa o un título seguido de dos puntos
    if (ctx?.free && !line && !colon) continue;
    if (h.k === 'section' && !colon && !line && !/^\s*$|[.,;:\n]\s*$/.test(gap)) continue;
    if (h.sec?.keep && ctx === h.sec) continue;
    let end = h.e, body = '';
    if (h.k === 'tail') {
      const stop = /[;\n]|\.(?!\d)/.exec(text.slice(h.e));
      end = stop ? h.e + stop.index : text.length;
      const next = hits.slice(i + 1).find((x) => x.s >= h.e && x.s < end && (x.k === 'value' || (x.k === 'section' && /[,:]\s*$/.test(text.slice(0, x.s)) && /^\s*:/.test(text.slice(x.e)))));
      if (next) end = next.s;
      body = text.slice(h.e, end);
    }
    const before = { ctx };
    flush(pos, h.s);
    if (h.k === 'section') { ctx = h.sec!.key ? h.sec! : null; filled = false; }
    else {
      if (before.ctx?.free || h.k === 'tail') ctx = null;
      filled = true;
      if (h.run(body) === false) { pos = h.s; const c = clean(text.slice(h.s, end)); if (c) rest.push(c); }
    }
    pos = end;
  }
  flush(pos, text.length);

  // «diuresis» es un dato del día, no un examen
  if (texts.has('diuresis')) { set('diuresis', cap(['Diuresis', ...texts.get('diuresis')!].join(' ').replace(/,$/, ''))); texts.delete('diuresis'); }
  const out: Item[] = Object.keys(values).length ? [{ id: 'valores', kind: 'valores', title: 'Dictado', data: values }] : [];
  for (const [key, parts] of texts) {
    const f = FIELD[key];
    const free = ['analisis', 'antecedentes', 'problemas'].includes(key);
    const s = parts.map((x) => (key === 'problemas' ? x : cap(x))).join(key === 'problemas' ? ' / ' : '. ').replace(/\.\. /g, '. ');
    out.push({ id: `texto-${key}`, kind: 'texto', title: f.label, data: { section: f.section as SectionId, text: free && key !== 'analisis' ? s : s.replace(/\.?$/, '.'), ...(!free && evo.unconfirmed.includes(key) ? { mode: 'reemplazar' } : {}) } });
  }
  return { items: [...out, ...items], rest };
}

/** Valores con etiqueta dentro de una sección ya escrita, y el texto que queda sin ellos. */
export function extractValues(text: string, skip: string[] = []): { values: Record<string, string>; left: string } {
  const values: Record<string, string> = {};
  let k0 = '';
  const hits = valueHits(text, (k, v) => { k0 = k; if (!skip.includes(k) && !(k in values)) values[k] = v; }).sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s));
  let left = '', pos = 0;
  for (const h of hits) {
    if (h.s < pos) continue;
    h.run('');
    if (skip.includes(k0)) continue;
    left += text.slice(pos, h.s) + ' ';
    pos = h.e;
  }
  return { values, left: left + text.slice(pos) };
}
