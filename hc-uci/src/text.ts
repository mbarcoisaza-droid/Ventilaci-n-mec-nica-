/** Documento final: texto plano con el formato de la evolución de UCI. */
import { Evolution, Patient, Section } from './model';
import { abxLine, dxNumbers, microLine, value } from './logic';
import { ageAt, dayDiff, endDot, fmtDate, fmtDateTime, show } from './util';

const join = (parts: (string | false | undefined)[], sep = ' ') => parts.filter(Boolean).join(sep);

export function evolutionSections(p: Patient, e: Evolution): Section[] {
  if (e.frozen) return e.frozen;
  const out: Section[] = [];
  const v = (k: string) => show(k, value(e, k));
  /** etiqueta + valor + unidad, u omitido si está vacío */
  const f = (label: string, k: string, unit = '', dot = '.') => (v(k) ? `${label}: ${v(k)}${unit}${dot}` : '');
  const mk = (k: string) => (e.unconfirmed.includes(k) && e.values[k]?.trim() ? ' [SIN CONFIRMAR]' : '');
  const t = (k: string, dot = true) => {
    const s = (e.values[k] ?? '').trim();
    return s && (dot ? endDot(s) : s) + mk(k);
  };
  const add = (id: string, title: string, lines: (string | false | undefined)[], inline = true) => {
    const body = lines.filter(Boolean).join('\n');
    // sin texto inicial, las líneas de datos empiezan debajo del título
    if (body) out.push({ id, title, text: `${title}:${inline && !/^(- |[A-ZÍÓ ]+:\n)/.test(body) ? ' ' : '\n'}${body}` });
  };

  const age = ageAt(p.birth, e.date) ?? (p.age || null);
  out.push({
    id: 'encabezado', title: 'Encabezado',
    text: `EVOLUCION UNIDAD DE CUIDADOS INTENSIVOS ${e.shift} - ${fmtDate(e.date)}\n${join([p.name.toUpperCase(), age !== null && `EDAD: ${age} AÑOS`, p.doc && `C.C: ${p.doc}`], ', ')}`,
  });

  const nums = dxNumbers(e.dx);
  add('dx', 'DIAGNÓSTICOS', e.dx.map((d, i) => `${nums[i]}${nums[i].includes('.') ? '' : '.'} ${d.text}${d.resolved && !/resuelt/i.test(d.text) ? ' (resuelto)' : ''}`), false);
  add('antecedentes', 'ANTECEDENTES', [t('antecedentes', false)]);
  add('problemas', 'PROBLEMAS', [t('problemas', false)]);
  add('subjetivo', 'SUBJETIVO', [t('subjetivo')]);
  add('objetivo', 'OBJETIVO', [t('objetivo')]);

  const llen = (k: string) => e.values[k]?.trim() && `Llenado capilar ${endDot(e.values[k].trim())}${mk(k)}`;
  const ta = v('tas') || v('tad') ? `Tensión arterial: ${v('tas') || '-'}/${v('tad') || '-'} mmHg.` : '';
  add('cardio', 'CARDIOVASCULAR', [
    join([f('Frecuencia cardiaca', 'fc', ' latidos por minuto'), ta, f('Tensión arterial media', 'tam', ' mmHg')]),
    v('vaso') && `Soporte vasoactivo: ${endDot(v('vaso'))}`,
    join([t('ritmo'), llen('llenadoC'), t('cardioEx')]),
  ]);

  const vent = join([
    v('modo') && `Modo ${v('modo')},`, f('Frecuencia respiratoria', 'fr', ' respiraciones por minuto'), f('Saturación de oxígeno', 'sat', '%'),
    f('Fracción inspirada de oxígeno', 'fio2'), f('PEEP', 'peep'), f('Presión soporte', 'ps'), f('Volumen corriente', 'vt', ' cc'),
  ]).replace(/,$/, '.');
  const gas = join([f('pH', 'ph', '', ''), f('PaCO2', 'pco2', '', ''), f('PaO2', 'pao2', '', ''), f('HCO3', 'hco3', '', ''), f('Lactato', 'lactato', '', ''), value(e, 'pafi') && `PaO2/FiO2: ${value(e, 'pafi')}`]);
  add('resp', 'RESPIRATORIO', [
    join([vent, join([e.values.via?.trim() && `Vía aérea: ${t('via')}`, t('respEx')])], ' // '),
    gas && `- Gases arteriales: ${gas}`,
  ]);

  const enteral = e.values.enteral?.trim();
  add('gastro', 'GASTROINTESTINAL', [
    join([
      t('gastroEx'),
      ...e.drains.filter((d) => d.cc.trim()).map((d) => `- Dren ${d.name.replace(/^dren\s+/i, '')} ${d.cc} cc`),
      v('oral') && `- Vía oral ${v('oral')} cc`,
      (enteral || v('enteralMl')) && `- ${enteral || 'Nutrición enteral'}${v('enteralMl') && ` ${v('enteralMl')} cc/h`}${mk('enteral')}`,
    ]).replace(/^- /, ''),
  ]);

  const labs = (...xs: string[]) => { const s = join(xs); return s && `- ${s}`; };
  add('hemato', 'HEMATOLÓGICO', [t('hematoEx'), labs(f('Hemoglobina', 'hb', '', ''), f('Hematocrito', 'hto', '%', ''), f('Plaquetas', 'plaq', '', ''))]);

  add('infeccioso', 'INFECCIOSO', [
    f('Temperatura', 'temp', '°C', ''),
    labs(join([join([f('Leucocitos', 'leu', '', ''), f('Neutrófilos', 'neu', '', ''), f('Linfocitos', 'lin', '', '')]), f('PCR', 'pcr', '', '')], ' // ')),
    e.micro.length > 0 && 'MICROBIOLOGÍA RECIENTE:\n' + e.micro.map((m) => `- ${microLine(m)}`).join('\n'),
    e.abx.length > 0 && 'ANTIBIÓTICO:\n' + e.abx.map((a) => abxLine(a) + (a.status === 'activo' && a.start && dayDiff(a.start, e.date) >= 0 ? ` (día ${dayDiff(a.start, e.date) + 1})` : '')).join('\n'),
  ]);

  add('renal', 'RENAL', [
    join([t('diuresis', false), v('bal') && `balance ${v('bal')} cc`, v('balAc') && `balance acumulado ${v('balAc')} cc`], ', '),
    labs(join([join([f('Sodio', 'na', '', ''), f('Cloro', 'cl', '', ''), f('Potasio', 'k', '', '')]), join([f('Nitrógeno ureico', 'bun', '', ''), f('Creatinina', 'cr', '', '')])], ' // ')),
  ]);
  add('metabolico', 'METABÓLICO', [join([v('gluco') && `Glucometrías: ${v('gluco')} mg/dl`, t('metab', false)], ' / ')]);
  add('extremidades', 'EXTREMIDADES', [join([t('extEx'), llen('llenadoE')])]);
  add('neuro', 'NEUROLÓGICO', [join([t('neuroEx'), v('sedacion') && `Sedación / analgesia: ${endDot(v('sedacion'))}`, f('RASS', 'rass'), f('CAM-ICU', 'cam')])]);
  add('dolor', 'ESCALA ANÁLOGA DE DOLOR', [v('dolor') && `${v('dolor')}/10`]);
  add('procedimientos', 'PROCEDIMIENTOS, IMÁGENES E INTERCONSULTAS', e.events.map((x) => `- ${fmtDate(x.date)} ${x.kind}: ${x.text}`), false);
  add('analisis', 'ANÁLISIS Y PLAN', [t('analisis', false)], false);
  add('pendientes', 'PENDIENTES', e.todos.filter((x) => !x.done).map((x) => `- ${x.text}`), false);
  if (e.signers.length) out.push({ id: 'firmas', title: 'Firmas', text: e.signers.join('\n') });
  return out;
}

export function evolutionText(p: Patient, e: Evolution): string {
  return [
    ...evolutionSections(p, e).map((s) => s.text),
    ...e.addenda.map((a) => `NOTA ACLARATORIA ${fmtDateTime(a.at)} - ${a.by}:\n${a.text}`),
  ].join('\n\n');
}
