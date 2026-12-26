/** Paciente ficticio para probar la app. No corresponde a ninguna persona. */
import { Patient, uid } from './model';
import { addAddendum, createEvolution, finalize, parseDx } from './logic';
import { nowLocal } from './util';

const shift = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return nowLocal(d).slice(0, 10); };

export function demoPatient(bed: number, by: string): Patient {
  const y = shift(-1);
  let p: Patient = { id: uid(), name: 'Paciente DEMO Ficticio', doc: '00000000', birth: '1960-05-14', bed, admitted: shift(-12), evolutions: [], novedades: [], series: [], log: [] };
  const e = createEvolution(p, y, 'DIA', by, y + 'T08:00');
  e.dx = parseDx('1. Neumonía adquirida en la comunidad severa\n1.1 Insuficiencia respiratoria hipoxémica\n1.2 Lesión renal aguda KDIGO II\n2. Fibrilación auricular paroxística revertida a ritmo sinusal\n3. Desacondicionamiento físico');
  e.values = {
    antecedentes: 'Hipertensión arterial y diabetes mellitus', problemas: 'Ventilación mecánica invasiva / anemia / lesión renal aguda',
    subjetivo: 'Familiar refiere que concilió el sueño, dolor modulado.', objetivo: 'En aceptables condiciones, sin soporte hemodinámico.',
    fc: '88', tas: '128', tad: '62', ritmo: 'Ritmo sinusal', llenadoC: 'menor a 2 segundos',
    modo: 'Presión Soporte', fr: '22', sat: '96', fio2: '0.40', peep: '8', ps: '12', via: 'Traqueostomía', respEx: 'Murmullo vesicular presente, sin ruidos sobreagregados.',
    gastroEx: 'Abdomen blando, depresible, no doloroso.', enteral: 'Fórmula enteral', enteralMl: '40',
    hematoEx: 'Sin evidencia de sangrado.', hb: '9.4', hto: '29.8', plaq: '312.000', temp: '36.8', leu: '12.400', neu: '9.100', lin: '1.900', pcr: '11.2',
    diuresis: 'Diuresis espontánea', bal: '-250', balAc: '840', na: '141', cl: '104', k: '4.1', bun: '32', cr: '1.6',
    gluco: '142-136-158-149', metab: 'Insulina según esquema', llenadoE: 'menor a 2 segundos', extEx: 'Sin edemas, pulsos periféricos presentes.',
    neuroEx: 'Alerta, tranquilo en el momento de la valoración, sin déficit neurológico.', rass: '0', dolor: '2',
    analisis: 'Paciente en destete progresivo de la ventilación mecánica. Estabilidad hemodinámica sin soporte vasopresor. Reactantes de fase aguda en descenso. Neumonía por Streptococcus pneumoniae en manejo. Continúa en la unidad para destete ventilatorio.',
  };
  e.micro = [{ id: uid(), date: shift(-9), sample: 'Hemocultivos 1 y 2', result: 'Positivos', germ: 'Streptococcus pneumoniae', sens: 'sensible a penicilina' }];
  e.abx = [{ id: uid(), name: 'Ceftriaxona', dose: '2 g/día', start: shift(-10), end: '', status: 'activo' }];
  e.drains = [{ id: uid(), name: 'Jackson-Pratt', cc: '80' }];
  e.signers = ['Dr. DEMO - Intensivista'];
  p = { ...p, evolutions: [e] };
  p = finalize(p, e.id, by, y + 'T11:00');
  return addAddendum(p, e.id, 'Nota de ejemplo: datos ficticios.', by, y + 'T15:30');
}
