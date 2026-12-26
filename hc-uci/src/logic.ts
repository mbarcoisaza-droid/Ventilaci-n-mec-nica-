/** Copia de un día a otro, integración de novedades y edición con registro de cambios. */
import {
  Abx, AbxStatus, AppData, Dx, EventKind, Evolution, FIELD, FIELDS, LogEntry, Mark, Novedad, Patient, SectionId, Shift, sectionTitle, uid,
} from './model';
import { fmtDate, fmtDateTime, num, show } from './util';
import { evolutionSections } from './text';

const order = (e: Evolution) => `${e.date}${e.shift === 'DIA' ? 0 : 1}`;
export const sorted = (p: Patient) => [...p.evolutions].sort((a, b) => order(a).localeCompare(order(b)));
export const lastEvolution = (p: Patient) => sorted(p).at(-1);
export const draftOf = (p: Patient) => p.evolutions.find((e) => e.status === 'borrador');
export const previousOf = (p: Patient, e: Evolution) => sorted(p).filter((x) => order(x) < order(e)).at(-1);
export const pendingOf = (p: Patient) => p.novedades.filter((n) => n.status === 'pendiente').sort((a, b) => a.at.localeCompare(b.at));

/** Valor con los cálculos automáticos (TAM y PaO2/FiO2) cuando no se digitaron. */
export function value(e: Evolution, key: string): string {
  const v = e.values[key]?.trim();
  if (v) return v;
  if (key === 'tam') {
    const s = num('tas', e.values.tas), d = num('tad', e.values.tad);
    if (s !== null && d !== null) return String(Math.round((s + 2 * d) / 3));
  }
  if (key === 'pafi') {
    const o = num('pao2', e.values.pao2), f = num('fio2', e.values.fio2);
    if (o !== null && f) return String(Math.round(o / f));
  }
  return '';
}

export function createEvolution(p: Patient, date: string, shift: Shift, by: string, now: string): Evolution {
  if (draftOf(p)) throw new Error('Hay una evolución en borrador. Finalícela o elimínela antes de crear otra.');
  if (p.evolutions.some((e) => e.date === date && e.shift === shift)) throw new Error('Ya existe una evolución para esa fecha y turno.');
  const base: Evolution = {
    id: uid(), date, shift, status: 'borrador', values: {}, valueAt: {}, marks: {}, unconfirmed: [], dx: [], micro: [], abx: [],
    drains: [], events: [], todos: [], signers: [], addenda: [], createdAt: now, createdBy: by,
  };
  const prev = previousOf(p, base);
  if (!prev) return base;
  for (const f of FIELDS) {
    const v = prev.values[f.key];
    if (f.carry === 'blank' || !v?.trim()) continue;
    base.values[f.key] = v;
    if (f.carry === 'confirm') base.unconfirmed.push(f.key);
  }
  const strip = <T extends { mark?: Mark }>(x: T): T => ({ ...x, mark: undefined });
  base.dx = prev.dx.map(strip);
  base.micro = prev.micro.map(strip);
  base.abx = prev.abx.map(strip);
  base.events = prev.events.map(strip);
  base.drains = prev.drains.map((d) => ({ ...strip(d), cc: '' }));
  base.todos = prev.todos.filter((t) => !t.done).map(strip);
  base.signers = [...prev.signers];
  return base;
}

/** Numeración automática 1, 1.1, 1.2, 2… */
export function dxNumbers(dx: Dx[]): string[] {
  let a = 0, b = 0;
  return dx.map((d) => {
    if (d.level === 0 || a === 0) { a++; b = 0; return `${a}`; }
    return `${a}.${++b}`;
  });
}

/** Convierte una lista pegada («1. …», «1.1 …») en diagnósticos; une las líneas partidas. */
export function parseDx(text: string): Dx[] {
  const out: Dx[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(\d{1,2})(?:\.(\d{1,2}))?[.)]?\s*(?=\D)(.+)$/.exec(line);
    if (m && (m[2] || /^\d+[.)]/.test(line))) out.push({ id: uid(), level: m[2] ? 1 : 0, text: m[3].trim() });
    else if (out.length && /^\d+(\.\d+)?[.)\s]/m.test(text)) out[out.length - 1].text += ' ' + line;
    else out.push({ id: uid(), level: 0, text: line.replace(/^[-•]\s*/, '') });
  }
  return out;
}

// ───────────── Integración de novedades ─────────────

export interface Change {
  id: string; // novedad:campo
  nov: Novedad;
  key?: string;
  section: string;
  label: string;
  before: string;
  after: string;
  /** texto que se puede corregir en la vista previa */
  edit?: string;
  /** lectura más antigua que la vigente: solo pasa a tendencias */
  trendOnly?: boolean;
  warning?: string;
}

const JOIN: Record<string, string> = { problemas: ' / ', antecedentes: ', ', analisis: '\n' };
const TEXT_FIELD: Record<SectionId, string> = {
  antecedentes: 'antecedentes', problemas: 'problemas', subjetivo: 'subjetivo', objetivo: 'objetivo', cardio: 'cardioEx', resp: 'respEx',
  gastro: 'gastroEx', hemato: 'hematoEx', infeccioso: 'analisis', renal: 'diuresis', metabolico: 'metab', extremidades: 'extEx',
  neuro: 'neuroEx', dolor: 'analisis', analisis: 'analisis',
};
/** Secciones que admiten una novedad de texto libre. */
export const TEXT_SECTIONS: SectionId[] = ['subjetivo', 'objetivo', 'antecedentes', 'problemas', 'cardio', 'resp', 'gastro', 'hemato', 'renal', 'metabolico', 'extremidades', 'neuro', 'analisis'];

export const abxLine = (a: Pick<Abx, 'name' | 'dose' | 'start' | 'end' | 'status'>) =>
  `${a.name}${a.dose ? ' ' + a.dose : ''}${a.start ? ' fecha inicio: ' + fmtDate(a.start) : ''} - ${a.status === 'activo' ? 'Activo' : [{ completado: 'Completado', suspendido: 'Suspendido', finalizado: a.end ? '' : 'Finalizado' }[a.status], fmtDate(a.end)].filter(Boolean).join(' ')}`;

export const microLine = (m: { date: string; sample: string; result: string; germ: string; sens: string }) =>
  [[fmtDate(m.date), m.sample].filter(Boolean).join(' '), [m.result, m.germ, m.sens].filter(Boolean).join(' - ')].filter(Boolean).join(m.sample ? ': ' : ' ');

const cap = (s: string) => s.trim().charAt(0).toUpperCase() + s.trim().slice(1);
const insertByDate = <T extends { date: string }>(list: T[], x: T) => [...list, x].sort((a, b) => a.date.localeCompare(b.date));

/**
 * Aplica las novedades en orden cronológico sobre una copia de la evolución.
 * Devuelve cada cambio con su antes/después; los excluidos se listan pero no se aplican.
 */
export function integrate(evo: Evolution, novs: Novedad[], opts: { excluded?: Set<string>; edits?: Record<string, string>; by?: string; now?: string } = {}) {
  const e: Evolution = structuredClone(evo);
  const changes: Change[] = [];
  const trend: { key: string; value: string; at: string; nov: string }[] = [];
  const replaced: { key: string; value: string }[] = [];
  const on = (id: string) => !opts.excluded?.has(id);
  const edited = (id: string, v: string) => opts.edits?.[id] ?? v;

  for (const n of [...novs].sort((a, b) => a.at.localeCompare(b.at))) {
    const mark: Mark = { at: n.at, by: n.by, nov: n.id };
    const d = n.data;
    const day = n.at.slice(0, 10);
    const nextMorning = evo.shift === 'NOCHE' && new Date(Date.parse(evo.date + 'T12:00Z') + 86400000).toISOString().slice(0, 10) === day;
    const warning = day !== evo.date && !nextMorning ? `Registrada el ${fmtDate(day)}, no el día de esta evolución` : undefined;

    if (n.kind === 'valores') {
      for (const f of FIELDS) {
        if (!d[f.key]?.trim()) continue;
        const id = `${n.id}:${f.key}`;
        const after = edited(id, d[f.key].trim());
        const before = value(e, f.key);
        const trendOnly = !!e.values[f.key]?.trim() && !!e.valueAt[f.key] && e.valueAt[f.key] > n.at;
        changes.push({ id, nov: n, key: f.key, section: f.section, label: f.label, before: show(f.key, before), after: show(f.key, after), edit: after, trendOnly, warning });
        if (!on(id) || !after.trim()) continue;
        trend.push({ key: f.key, value: after, at: n.at, nov: n.id });
        if (trendOnly) continue;
        if (e.values[f.key]?.trim() && !e.valueAt[f.key]) replaced.push({ key: f.key, value: e.values[f.key] });
        // una TA nueva invalida la media digitada antes
        if ((f.key === 'tas' || f.key === 'tad') && !d.tam?.trim()) { delete e.values.tam; delete e.marks.tam; delete e.valueAt.tam; }
        e.values[f.key] = after;
        e.valueAt[f.key] = n.at;
        e.marks[f.key] = mark;
        e.unconfirmed = e.unconfirmed.filter((k) => k !== f.key);
      }
    } else if (n.kind === 'texto') {
      const key = TEXT_FIELD[d.section as SectionId] ?? 'analisis';
      const id = `${n.id}:texto`;
      const add = edited(id, d.text ?? '').trim();
      const before = e.values[key] ?? '';
      const replace = d.mode === 'reemplazar' && !!add;
      const after = replace ? add : before.trim() && add ? before.trimEnd().replace(key === 'antecedentes' ? /\.$/ : /$^/, '') + (JOIN[key] ?? (/[.!?:]$/.test(before.trimEnd()) ? ' ' : '. ')) + add : before || add;
      changes.push({ id, nov: n, key, section: FIELD[key].section, label: FIELD[key].label, before, after, edit: add, warning });
      if (on(id) && add) { e.values[key] = after; e.marks[key] = mark; if (replace) e.unconfirmed = e.unconfirmed.filter((k) => k !== key); }
    } else {
      const id = `${n.id}:item`;
      const item = { id: uid(), mark };
      let c: Pick<Change, 'section' | 'label' | 'before' | 'after'>;
      let apply: () => void;
      if (n.kind === 'cultivo') {
        const m = { ...item, date: d.date || day, sample: d.sample ?? '', result: d.result ?? '', germ: d.germ ?? '', sens: d.sens ?? '' };
        c = { section: 'infeccioso', label: 'Microbiología', before: '', after: microLine(m) };
        apply = () => { e.micro = insertByDate(e.micro, m); };
      } else if (n.kind === 'abx') {
        const old = d.action === 'iniciar' ? undefined : e.abx.find((a) => a.id === d.target);
        const status: AbxStatus = d.action === 'suspender' ? 'suspendido' : d.action === 'completar' ? 'completado' : 'activo';
        const next: Abx = old
          ? { ...old, status, end: d.date || day, mark }
          : { ...item, name: cap(d.name ?? ''), dose: d.dose ?? '', start: status === 'activo' ? d.date || day : '', end: status === 'activo' ? '' : d.date || day, status };
        c = { section: 'infeccioso', label: 'Antibiótico', before: old ? abxLine(old) : '', after: abxLine(next) };
        apply = () => { e.abx = old ? e.abx.map((a) => (a.id === old.id ? next : a)) : [...e.abx, next]; };
      } else if (n.kind === 'dx') {
        const old = d.action === 'agregar' ? undefined : e.dx.find((x) => x.id === d.target);
        const lost = d.action !== 'agregar' && !old;
        const next: Dx = old
          ? d.action === 'resolver' ? { ...old, resolved: true, mark } : { ...old, text: d.text, mark }
          : { ...item, level: d.parent ? 1 : 0, text: d.text || d.name || '' };
        const line = (x: Dx) => x.text + (x.resolved ? ' (resuelto)' : '');
        c = { section: 'dx', label: lost ? 'Diagnóstico (el original ya no está: se agrega)' : 'Diagnóstico', before: old ? line(old) : '', after: line(next) };
        apply = () => {
          if (old) e.dx = e.dx.map((x) => (x.id === old.id ? next : x));
          else {
            const p = e.dx.findIndex((x) => x.id === d.parent);
            let i = e.dx.length;
            if (p >= 0) { i = p + 1; while (i < e.dx.length && e.dx[i].level === 1) i++; } else next.level = 0;
            e.dx = [...e.dx.slice(0, i), next, ...e.dx.slice(i)];
          }
        };
      } else if (n.kind === 'dren') {
        const name = cap(d.name ?? '');
        const old = e.drains.find((x) => x.name.toLowerCase() === name.toLowerCase());
        c = { section: 'gastro', label: `Dren ${name}`, before: old?.cc ? `${old.cc} cc` : '', after: `${d.cc} cc` };
        apply = () => {
          trend.push({ key: `dren:${name}`, value: d.cc, at: n.at, nov: n.id });
          if (old?.cc && old.mark && old.mark.at > n.at) return;
          e.drains = old ? e.drains.map((x) => (x.id === old.id ? { ...x, cc: d.cc, mark } : x)) : [...e.drains, { ...item, name, cc: d.cc }];
        };
      } else if (n.kind === 'evento') {
        const ev = { ...item, kind: d.kind as EventKind, date: d.date || day, text: d.text ?? '' };
        c = { section: 'procedimientos', label: ev.kind, before: '', after: `${fmtDate(ev.date)} ${ev.text}` };
        apply = () => { e.events = insertByDate(e.events, ev); };
      } else {
        c = { section: 'pendientes', label: 'Pendiente', before: '', after: d.text ?? '' };
        apply = () => { e.todos = [...e.todos, { ...item, text: d.text ?? '', done: false }]; };
      }
      changes.push({ id, nov: n, ...c, warning: n.kind === 'dren' ? warning : undefined });
      if (on(id)) apply();
    }
  }
  return { evolution: e, changes, trend, replaced };
}

/** Confirma la integración en el paciente. Lo no aceptado sigue pendiente. */
export function commitIntegration(p: Patient, evoId: string, excluded: Set<string>, edits: Record<string, string>, by: string, now: string, only?: Set<string>): Patient {
  const evo = p.evolutions.find((e) => e.id === evoId);
  if (!evo || evo.status === 'final') return p;
  const novs = pendingOf(p).filter((n) => !only || only.has(n.id));
  const r = integrate(evo, novs, { excluded, edits, by, now });
  const accepted = r.changes.filter((c) => !excluded.has(c.id));
  if (!accepted.length) return p;
  const novedades: Novedad[] = [];
  for (const n of p.novedades) {
    const mine = r.changes.filter((c) => c.nov.id === n.id);
    const yes = mine.filter((c) => !excluded.has(c.id));
    if (!yes.length) { novedades.push(n); continue; }
    const done = { status: 'integrada' as const, evoId, doneAt: now, doneBy: by };
    if (n.kind !== 'valores') {
      novedades.push({ ...n, ...done, data: n.kind === 'texto' ? { ...n.data, text: yes[0].edit ?? '' } : n.data });
      continue;
    }
    novedades.push({ ...n, ...done, data: Object.fromEntries(yes.map((c) => [c.key!, c.edit ?? ''])) });
    const rest = mine.filter((c) => excluded.has(c.id));
    if (rest.length) novedades.push({ ...n, id: uid(), data: Object.fromEntries(rest.map((c) => [c.key!, n.data[c.key!]])) });
  }
  const log: LogEntry[] = accepted.map((c) => ({
    at: now, by, evo: evoId, action: c.trendOnly ? 'Agregó a tendencias' : 'Integró novedad', what: `${c.label} (registrada ${fmtDateTime(c.nov.at)} por ${c.nov.by})`, from: c.before, to: c.after,
  }));
  return {
    ...p,
    novedades,
    evolutions: p.evolutions.map((e) => (e.id === evoId ? r.evolution : e)),
    series: [...p.series, ...r.replaced.map((x) => ({ key: x.key, value: x.value, at: evo.date, evo: evoId })), ...r.trend.map((x) => ({ ...x, evo: evoId }))],
    log: [...p.log, ...log],
  };
}

// ───────────── Edición ─────────────

/** Aplica un cambio al borrador y lo registra. Una evolución final nunca se modifica. */
export function editEvolution(p: Patient, evoId: string, fn: (e: Evolution) => Evolution, entry?: Omit<LogEntry, 'evo'>): Patient {
  const cur = p.evolutions.find((e) => e.id === evoId);
  if (!cur || cur.status === 'final') return p;
  const log = [...p.log];
  if (entry) {
    // las pulsaciones seguidas en el mismo campo forman una sola entrada
    const last = log.at(-1);
    if (last && last.evo === evoId && last.action === entry.action && last.what === entry.what && last.by === entry.by && Date.parse(entry.at) - Date.parse(last.at) <= 120000) {
      log.pop();
      if (last.from !== entry.to) log.push({ ...last, to: entry.to });
    } else log.push({ ...entry, evo: evoId });
  }
  return { ...p, log, evolutions: p.evolutions.map((e) => (e.id === evoId ? fn(e) : e)) };
}

export function setValue(p: Patient, evoId: string, key: string, v: string, by: string, now: string): Patient {
  const cur = p.evolutions.find((e) => e.id === evoId);
  if (!cur || cur.status === 'final') return p;
  // corregir a mano un dato integrado reemplaza también su punto en tendencias
  const nov = cur.marks[key]?.nov;
  const q = nov ? { ...p, series: p.series.filter((s) => !(s.key === key && s.nov === nov)) } : p;
  return editEvolution(
    q, evoId,
    (e) => {
      const marks = { ...e.marks }, valueAt = { ...e.valueAt };
      delete marks[key];
      delete valueAt[key];
      return { ...e, values: { ...e.values, [key]: v }, marks, valueAt, unconfirmed: e.unconfirmed.filter((k) => k !== key) };
    },
    { at: now, by, action: 'Editó', what: `${sectionTitle(FIELD[key].section)}: ${FIELD[key].label}`, from: cur.values[key] ?? '', to: v },
  );
}

export function setDrain(p: Patient, evoId: string, id: string, cc: string, by: string, now: string): Patient {
  const cur = p.evolutions.find((e) => e.id === evoId);
  const d = cur?.drains.find((x) => x.id === id);
  if (!cur || !d || cur.status === 'final') return p;
  const key = `dren:${d.name}`.toLowerCase();
  const q = d.mark ? { ...p, series: p.series.filter((s) => !(s.key.toLowerCase() === key && s.nov === d.mark!.nov)) } : p;
  return editEvolution(q, evoId, (e) => ({ ...e, drains: e.drains.map((x) => (x.id === id ? { ...x, cc, mark: undefined } : x)) }), { at: now, by, action: 'Editó', what: `Dren ${d.name}`, from: d.cc, to: cc });
}

export function finalize(p: Patient, evoId: string, by: string, now: string): Patient {
  const q = editEvolution(p, evoId, (e) => ({ ...e, status: 'final', finalizedAt: now, finalizedBy: by, frozen: evolutionSections(p, e) }));
  return q === p ? p : { ...q, log: [...q.log, { at: now, by, evo: evoId, action: 'Finalizó', what: 'Evolución' }] };
}

export function addAddendum(p: Patient, evoId: string, text: string, by: string, now: string): Patient {
  return {
    ...p,
    evolutions: p.evolutions.map((e) => (e.id === evoId && e.status === 'final' ? { ...e, addenda: [...e.addenda, { at: now, by, text }] } : e)),
    log: [...p.log, { at: now, by, evo: evoId, action: 'Agregó nota aclaratoria', what: 'Evolución', to: text }],
  };
}

/** Elimina un borrador; sus novedades vuelven a quedar pendientes. */
export function deleteDraft(p: Patient, evoId: string, by: string, now: string): Patient {
  const e = p.evolutions.find((x) => x.id === evoId);
  if (!e || e.status === 'final') return p;
  return {
    ...p,
    evolutions: p.evolutions.filter((x) => x.id !== evoId),
    series: p.series.filter((s) => s.evo !== evoId),
    novedades: p.novedades.map((n) => (n.evoId === evoId && n.status === 'integrada' ? { ...n, status: 'pendiente', evoId: undefined, doneAt: undefined, doneBy: undefined } : n)),
    log: [...p.log, { at: now, by, action: 'Eliminó borrador', what: `Evolución ${e.shift} ${fmtDate(e.date)}` }],
  };
}

export interface TrendPoint { at: string; value: number; source: string }

/** Lecturas de una variable: las integradas más las digitadas en cada evolución. */
export function trendOf(p: Patient, key: string): TrendPoint[] {
  const parse = (v: string) => (key.startsWith('dren:') ? num('oral', v) : num(key, v));
  const pts: TrendPoint[] = [];
  for (const s of p.series) if (s.key.toLowerCase() === key.toLowerCase()) { const v = parse(s.value); if (v !== null) pts.push({ at: s.at, value: v, source: s.nov ? 'Novedad' : 'Evolución' }); }
  for (const e of p.evolutions) {
    const drain = key.startsWith('dren:') ? e.drains.find((d) => `dren:${d.name}`.toLowerCase() === key.toLowerCase()) : undefined;
    if (drain ? drain.mark : e.valueAt[key]) continue;
    const v = parse(key.startsWith('dren:') ? drain?.cc ?? '' : value(e, key));
    if (v !== null) pts.push({ at: key === 'tam' && e.valueAt.tas ? e.valueAt.tas : e.date + (e.shift === 'NOCHE' ? 'T20:00' : ''), value: v, source: 'Evolución' });
  }
  return pts.sort((a, b) => a.at.localeCompare(b.at));
}

export const mapPatient = (d: AppData, id: string, fn: (p: Patient) => Patient): AppData => ({ ...d, patients: d.patients.map((p) => (p.id === id ? fn(p) : p)) });

/** Evolución en la que cae lo que se registra ahora; crea la siguiente libre si hace falta. */
export function nextSlot(p: Patient, now: string): { date: string; shift: Shift } | null {
  const h = +now.slice(11, 13);
  const cur: Shift = h >= 7 && h < 19 ? 'DIA' : 'NOCHE';
  // la madrugada pertenece al turno de noche del día anterior
  const date = h < 7 ? new Date(Date.parse(now.slice(0, 10) + 'T12:00Z') - 86400000).toISOString().slice(0, 10) : now.slice(0, 10);
  const free = (d: string, s: Shift) => !p.evolutions.some((e) => e.date === d && e.shift === s);
  return free(date, cur) ? { date, shift: cur } : null;
}

/** ¿El borrador abierto corresponde al turno actual? */
export const isCurrent = (e: Evolution, now: string) => {
  if (e.date === now.slice(0, 10)) return true;
  return e.shift === 'NOCHE' && +now.slice(11, 13) < 12 && new Date(Date.parse(e.date + 'T12:00Z') + 86400000).toISOString().slice(0, 10) === now.slice(0, 10);
};

/** Agrega al paciente una HC pegada: la de hoy queda como borrador; la anterior, cerrada con su texto original. */
export function addImported(p: Patient, x: { date: string; shift: Shift; evo: Partial<Evolution> }, raw: string, by: string, now: string): Patient {
  if (p.evolutions.some((e) => e.date === x.date && e.shift === x.shift)) throw new Error(`Ya hay una evolución del ${fmtDate(x.date)} en ese turno.`);
  const past = x.date < now.slice(0, 10);
  if (!past && draftOf(p)) throw new Error('Ya hay una evolución en borrador para hoy.');
  const e: Evolution = {
    id: uid(), date: x.date, shift: x.shift, status: past ? 'final' : 'borrador', values: {}, valueAt: {}, marks: {}, unconfirmed: [], dx: [], micro: [], abx: [], drains: [], events: [], todos: [], signers: [], addenda: [],
    createdAt: now, createdBy: by, ...x.evo, ...(past ? { finalizedAt: now, finalizedBy: `${by} (HC pegada)`, frozen: [{ id: 'original', title: 'HC pegada', text: raw.trim() }] } : {}),
  };
  return { ...p, evolutions: [...p.evolutions, e], log: [...p.log, { at: now, by, evo: e.id, action: 'Pegó', what: `HC del ${fmtDate(x.date)}` }] };
}
