import { AppData, emptyData, Evolution, NovKind, Patient } from './model';
import { addAddendum, commitIntegration, createEvolution, deleteDraft, dxNumbers, finalize, integrate, parseDx, pendingOf, setValue, trendOf, value } from './logic';
import { check } from './checks';
import { evolutionText } from './text';
import { deriveKey, open, seal } from './crypto';
import { buildDocx } from './docx';
import { diffWords } from './diff';
import { affirms, ageAt, num, show } from './util';

const BY = 'Residente DEMO';
const patient = (): Patient => ({ id: 'p', name: 'Paciente Demo', doc: '000', birth: '1959-03-10', bed: 1, admitted: '2026-12-01', evolutions: [], novedades: [], series: [], log: [] });
const start = (date = '2026-12-23', fill: Partial<Evolution> = {}, p = patient()): Patient => ({ ...p, evolutions: [...p.evolutions, { ...createEvolution(p, date, 'DIA', BY, date + 'T08:00'), ...fill }] });
let seq = 0;
const nov = (p: Patient, kind: NovKind, data: Record<string, string>, at = '2026-12-23T10:00'): Patient => ({ ...p, novedades: [...p.novedades, { id: `n${++seq}`, kind, title: kind, data, at, by: BY, status: 'pendiente' }] });
const all = (p: Patient, ex: string[] = [], edits = {}) => commitIntegration(p, p.evolutions.at(-1)!.id, new Set(ex), edits, BY, '2026-12-23T12:00');
const evo = (p: Patient) => p.evolutions.at(-1)!;

describe('números y texto', () => {
  it('distingue miles y decimales', () => {
    expect(num('plaq', '363.000')).toBe(363000);
    expect(num('leu', '10,200')).toBe(10200);
    expect(num('k', '3,6')).toBe(3.6);
    expect(num('hb', '9.1')).toBe(9.1);
    expect(num('fio2', '35')).toBe(0.35);
    expect(num('bal', '-250')).toBe(-250);
    expect(num('k', 'alto')).toBeNull();
    expect(show('plaq', '363000')).toBe('363.000');
  });
  it('reconoce negaciones', () => {
    expect(affirms('Paciente febril', /\bfebril/)).toBe(true);
    expect(affirms('Paciente afebril', /\bfebril/)).toBe(false);
    expect(affirms('sin fiebre en 24 horas', /\bfiebre/)).toBe(false);
    expect(affirms('hipernatremia resuelta', /hipernatremi/)).toBe(false);
    expect(affirms('K 3.6. Hipernatremia', /hipernatremi/)).toBe(true);
  });
  it('calcula la edad a la fecha de la evolución', () => {
    expect(ageAt('1959-12-24', '2026-12-23')).toBe(66);
    expect(ageAt('1959-12-23', '2026-12-23')).toBe(67);
  });
});

describe('copia de un día a otro', () => {
  const prev = () => start('2026-12-22', {
    values: { fc: '85', na: '150', gluco: '120', subjetivo: 'Bien', dolor: '2', antecedentes: 'HTA', cardioEx: 'Rítmico', analisis: 'Plan de ayer', modo: 'PSV' },
    dx: parseDx('1. A\n1.1 B'), drains: [{ id: 'd', name: 'Jackson', cc: '500' }], abx: [{ id: 'a', name: 'Oxacilina', dose: '', start: '2026-12-18', end: '', status: 'activo' }],
    todos: [{ id: 't1', text: 'hecho', done: true }, { id: 't2', text: 'falta', done: false }], signers: ['X'],
  });

  it('conserva lo estable, vacía lo variable y marca lo que hay que confirmar', () => {
    const p0 = prev();
    const p1 = finalize(p0, p0.evolutions[0].id, BY, '2026-12-22T10:00');
    const e = createEvolution(p1, '2026-12-23', 'DIA', BY, '2026-12-23T08:00');
    for (const k of ['fc', 'na', 'gluco', 'subjetivo', 'dolor', 'modo']) expect(e.values[k]).toBeUndefined();
    expect(e.values.antecedentes).toBe('HTA');
    expect(e.unconfirmed.sort()).toEqual(['analisis', 'cardioEx']);
    expect(e.drains).toMatchObject([{ name: 'Jackson', cc: '' }]);
    expect(e.dx.map((d) => d.text)).toEqual(['A', 'B']);
    expect(e.abx[0].status).toBe('activo');
    expect(e.todos.map((t) => t.text)).toEqual(['falta']);
    const text = evolutionText(p1, e);
    expect(text).not.toContain('85');
    expect(text).toContain('Rítmico. [SIN CONFIRMAR]');
  });
  it('no permite dos borradores ni repetir fecha y turno', () => {
    const p = start();
    expect(() => createEvolution(p, '2026-12-24', 'DIA', BY, '')).toThrow(/borrador/);
    const f = finalize(p, evo(p).id, BY, '');
    expect(() => createEvolution(f, '2026-12-23', 'DIA', BY, '')).toThrow(/Ya existe/);
  });
});

describe('integración de novedades', () => {
  it('reemplaza el valor del día y conserva el anterior en tendencias', () => {
    let p = start('2026-12-23', { values: { na: '150' } });
    p = all(nov(p, 'valores', { na: '153', k: '3.6' }));
    expect(evo(p).values).toMatchObject({ na: '153', k: '3.6' });
    expect(trendOf(p, 'na').map((x) => x.value)).toEqual([150, 153]);
    expect(evo(p).marks.na).toMatchObject({ by: BY, at: '2026-12-23T10:00' });
    expect(pendingOf(p)).toHaveLength(0);
  });
  it('una lectura más antigua no pisa la vigente', () => {
    let p = all(nov(start(), 'valores', { fc: '90' }, '2026-12-23T14:00'));
    p = all(nov(p, 'valores', { fc: '70' }, '2026-12-23T08:00'));
    expect(evo(p).values.fc).toBe('90');
    expect(trendOf(p, 'fc').map((x) => x.value)).toEqual([70, 90]);
  });
  it('lo no aceptado sigue pendiente y lo editado se respeta', () => {
    const p0 = nov(start(), 'valores', { na: '153', k: '36' });
    const id = p0.novedades[0].id;
    const p = all(p0, [`${id}:na`], { [`${id}:k`]: '3.6' });
    expect(evo(p).values.k).toBe('3.6');
    expect(evo(p).values.na).toBeUndefined();
    expect(pendingOf(p).map((n) => n.data)).toEqual([{ na: '153' }]);
  });
  it('corregir a mano un dato integrado corrige la tendencia', () => {
    let p = all(nov(start(), 'valores', { k: '36' }));
    p = setValue(p, evo(p).id, 'k', '3.6', BY, '2026-12-23T12:30');
    expect(trendOf(p, 'k').map((x) => x.value)).toEqual([3.6]);
  });
  it('una TA nueva recalcula la media', () => {
    const p = all(nov(start('2026-12-23', { values: { tas: '100', tad: '50', tam: '60' } }), 'valores', { tas: '120', tad: '60' }));
    expect(value(evo(p), 'tam')).toBe('80');
  });
  it('agrega cultivos en orden, sin borrar los previos', () => {
    let p = start('2026-12-23', { micro: [{ id: 'm', date: '2026-12-14', sample: 'Hemocultivo', result: 'Negativo', germ: '', sens: '' }] });
    p = all(nov(p, 'cultivo', { date: '2026-12-08', sample: 'Urocultivo', result: 'Negativo' }));
    expect(evo(p).micro.map((m) => m.sample)).toEqual(['Urocultivo', 'Hemocultivo']);
  });
  it('actualiza antibióticos', () => {
    let p = all(nov(start(), 'abx', { action: 'iniciar', name: 'oxacilina', date: '2026-12-18' }));
    p = all(nov(p, 'abx', { action: 'completar', target: evo(p).abx[0].id, date: '2026-12-23' }, '2026-12-23T11:00'));
    expect(evo(p).abx).toHaveLength(1);
    expect(evo(p).abx[0]).toMatchObject({ name: 'Oxacilina', status: 'completado', start: '2026-12-18', end: '2026-12-23' });
  });
  it('numera diagnósticos y subdiagnósticos', () => {
    const dx = parseDx('1.Peritonitis\n1.1 Hipertensión\nabdominal.\n2. Otra\n10. Diez');
    expect(dx.map((d) => d.text)).toEqual(['Peritonitis', 'Hipertensión abdominal.', 'Otra', 'Diez']);
    let p = all(nov(start('2026-12-23', { dx }), 'dx', { action: 'agregar', parent: dx[0].id, text: 'Nuevo' }));
    expect(dxNumbers(evo(p).dx)).toEqual(['1', '1.1', '1.2', '2', '3']);
    expect(evo(p).dx[2].text).toBe('Nuevo');
    p = all(nov(p, 'dx', { action: 'resolver', target: dx[2].id }));
    expect(evolutionText(p, evo(p))).toContain('2. Otra (resuelto)');
  });
  it('el texto libre se agrega al final sin confirmar lo copiado', () => {
    const p = all(nov(start('2026-12-23', { values: { analisis: 'Plan previo.', problemas: 'A' }, unconfirmed: ['analisis'] }), 'texto', { section: 'analisis', text: 'Nuevo dato.' }));
    expect(evo(p).values.analisis).toBe('Plan previo.\nNuevo dato.');
    expect(evo(p).unconfirmed).toEqual(['analisis']);
  });
  it('advierte si la novedad es de otro día', () => {
    const p = nov(start(), 'valores', { fc: '80' }, '2026-12-22T10:00');
    expect(integrate(evo(p), p.novedades).changes[0].warning).toContain('22.12.2026');
  });
  it('eliminar el borrador devuelve las novedades a pendientes', () => {
    let p = all(nov(start(), 'valores', { fc: '80' }));
    p = deleteDraft(p, evo(p).id, BY, '');
    expect(p.evolutions).toHaveLength(0);
    expect(pendingOf(p)).toHaveLength(1);
    expect(trendOf(p, 'fc')).toEqual([]);
  });
});

describe('evolución finalizada', () => {
  it('no cambia; solo admite notas aclaratorias', () => {
    let p = start('2026-12-23', { values: { fc: '80' } });
    const id = evo(p).id;
    p = finalize(p, id, BY, '2026-12-23T11:00');
    expect(setValue(p, id, 'fc', '99', BY, '2026-12-23T12:00')).toBe(p);
    expect(all(nov(p, 'valores', { fc: '99' })).evolutions).toEqual(p.evolutions);
    const text = evolutionText(p, evo(p));
    p = addAddendum({ ...p, name: 'Otro nombre' }, id, 'Aclaración', BY, '2026-12-23T13:00');
    expect(evolutionText(p, evo(p))).toBe(`${text}\n\nNOTA ACLARATORIA 23.12.2026 13:00 - ${BY}:\nAclaración`);
  });
  it('agrupa las pulsaciones seguidas en el registro de cambios', () => {
    let p = start();
    const id = evo(p).id;
    for (const v of ['1', '12', '120']) p = setValue(p, id, 'tas', v, BY, '2026-12-23T12:00');
    expect(p.log).toMatchObject([{ from: '', to: '120' }]);
  });
});

// caso inventado con inconsistencias a propósito; no corresponde a ninguna persona
const CASE: Partial<Evolution> = {
  dx: parseDx('1. Peritonitis secundaria\n2. Laparotomías (03.05.26 - ultima 09.05.26) traqueostomía (12.05.2026)\n3. Derrame pleural - 15.05.26 toracentesis diagnóstica\n4. Neumonía por s. aureus sensible'),
  values: {
    antecedentes: 'Hipotiroidismo', problemas: 'Ventilación mecánica invasiva / hiperkalemia', subjetivo: 'Dolor modulado', fc: '92', tas: '120', tad: '60', ritmo: 'Ritmo sinusal',
    llenadoC: 'menor a 2 segundos', llenadoE: '3 segundos', modo: 'Presión Soporte', fr: '18', sat: '95', fio2: '0.30', peep: '6', respEx: 'Murmullo vesicular presente', gastroEx: 'Abdomen blando', oral: '200', enteral: 'Fórmula polimérica', enteralMl: '35',
    hematoEx: 'Sin evidencia de sangrado', hb: '10.5', hto: '32', plaq: '280.000', temp: '36.5', leu: '9.800', neu: '6.100', lin: '2.300', pcr: '4.2', diuresis: 'Diuresis por sonda', bal: '-410', balAc: '900',
    na: '151', cl: '116', k: '4', bun: '28', cr: '1.4', gluco: '118-140-133', metab: 'Insulina según esquema', extEx: 'Sin edemas', neuroEx: 'Alerta', dolor: '3',
    analisis: 'Múltiples laparotomías hasta el cierre del 09.05.2026. El 14.05.2026 se realizó toracentesis. Aún sin aval inicio de vía oral. Febril, reactantes en descenso, ya completo pauta antibiótica por neumonía con aislamiento s.aureus sensible.',
  },
  drains: [{ id: 'd', name: 'Blake', cc: '60' }],
  micro: [{ id: 'm', date: '2026-05-10', sample: 'Lavado broncoalveolar', result: '>10.000 UFC/mL', germ: 'Staphylococcus aureus y Klebsiella pneumoniae', sens: '' }],
  abx: [{ id: 'a', name: 'Vancomicina', dose: '', start: '2026-05-10', end: '2026-05-12', status: 'suspendido' }, { id: 'b', name: 'Oxacilina', dose: '', start: '2026-05-12', end: '', status: 'activo' }],
  signers: ['Dr. DEMO - Intensivista', 'Residente DEMO - Medicina de urgencias'],
};

describe('alertas de coherencia', () => {
  it('detecta las inconsistencias del caso de referencia', () => {
    const p = start('2026-05-17', CASE);
    const t = check(p, evo(p)).map((a) => a.text).join('\n');
    for (const s of ['«febril»', 'hiperkalemia', 'Sodio 151', 'Cloro 116', 'sigue activo: Oxacilina', 'Llenado capilar distinto', 'no hay aval', 'Klebsiella', 'Fecha distinta de toracentesis: 15.05.26']) expect(t).toContain(s);
    for (const s of ['laparotomía', 'aureus', 'improbable', 'Plaquetas']) expect(t).not.toContain(s);
  });
  it('no da falsas alarmas en una evolución coherente', () => {
    const p = start('2026-05-17', { ...CASE, dx: parseDx('1. Peritonitis'), micro: [], abx: [], values: { ...CASE.values, k: '4', na: '140', cl: '102', hb: '13', cr: '1', oral: '', llenadoE: '< 2 segundos', problemas: 'Destete', analisis: 'Paciente afebril, sin hipernatremia.' } });
    expect(check(p, evo(p))).toEqual([]);
  });
  it('avisa de valores improbables', () => {
    const p = start('2026-12-23', { values: { k: '36', leu: '10.2', tas: '80', tad: '120', fc: 'x' } });
    const t = check(p, evo(p)).map((a) => a.text).join('\n');
    expect(t).toMatch(/Potasio: 36 es un valor improbable/);
    expect(t).toMatch(/Leucocitos: 10.2 es un valor improbable/);
    expect(t).toMatch(/diastólica es mayor/);
    expect(t).toMatch(/«x» no es un número/);
  });
});

describe('documento final', () => {
  it('respeta el formato', () => {
    const p = start('2026-05-17', CASE);
    expect(evolutionText(p, evo(p))).toMatchInlineSnapshot(`
      "EVOLUCION UNIDAD DE CUIDADOS INTENSIVOS DIA - 17.05.2026
      PACIENTE DEMO, EDAD: 67 AÑOS, C.C: 000

      DIAGNÓSTICOS:
      1. Peritonitis secundaria
      2. Laparotomías (03.05.26 - ultima 09.05.26) traqueostomía (12.05.2026)
      3. Derrame pleural - 15.05.26 toracentesis diagnóstica
      4. Neumonía por s. aureus sensible

      ANTECEDENTES: Hipotiroidismo

      PROBLEMAS: Ventilación mecánica invasiva / hiperkalemia

      SUBJETIVO: Dolor modulado.

      CARDIOVASCULAR: Frecuencia cardiaca: 92 latidos por minuto. Tensión arterial: 120/60 mmHg. Tensión arterial media: 80 mmHg.
      Ritmo sinusal. Llenado capilar menor a 2 segundos.

      RESPIRATORIO: Modo Presión Soporte, Frecuencia respiratoria: 18 respiraciones por minuto. Saturación de oxígeno: 95%. Fracción inspirada de oxígeno: 0.30. PEEP: 6. // Murmullo vesicular presente.

      GASTROINTESTINAL: Abdomen blando. - Dren Blake 60 cc - Vía oral 200 cc - Fórmula polimérica 35 cc/h

      HEMATOLÓGICO: Sin evidencia de sangrado.
      - Hemoglobina: 10.5 Hematocrito: 32% Plaquetas: 280.000

      INFECCIOSO: Temperatura: 36.5°C
      - Leucocitos: 9.800 Neutrófilos: 6.100 Linfocitos: 2.300 // PCR: 4.2
      MICROBIOLOGÍA RECIENTE:
      - 10.05.2026 Lavado broncoalveolar: >10.000 UFC/mL - Staphylococcus aureus y Klebsiella pneumoniae
      ANTIBIÓTICO:
      Vancomicina fecha inicio: 10.05.2026 - Suspendido 12.05.2026
      Oxacilina fecha inicio: 12.05.2026 - Activo (día 6)

      RENAL: Diuresis por sonda, balance -410 cc, balance acumulado 900 cc
      - Sodio: 151 Cloro: 116 Potasio: 4 // Nitrógeno ureico: 28 Creatinina: 1.4

      METABÓLICO: Glucometrías: 118-140-133 mg/dl / Insulina según esquema

      EXTREMIDADES: Sin edemas. Llenado capilar 3 segundos.

      NEUROLÓGICO: Alerta.

      ESCALA ANÁLOGA DE DOLOR: 3/10

      ANÁLISIS Y PLAN:
      Múltiples laparotomías hasta el cierre del 09.05.2026. El 14.05.2026 se realizó toracentesis. Aún sin aval inicio de vía oral. Febril, reactantes en descenso, ya completo pauta antibiótica por neumonía con aislamiento s.aureus sensible.

      Dr. DEMO - Intensivista
      Residente DEMO - Medicina de urgencias"
    `);
  });
  it('omite lo vacío', () => {
    const p = start();
    expect(evolutionText(p, evo(p))).toBe('EVOLUCION UNIDAD DE CUIDADOS INTENSIVOS DIA - 23.12.2026\nPACIENTE DEMO, EDAD: 67 AÑOS, C.C: 000');
  });
  it('genera un .docx con firma zip', () => {
    const u = buildDocx([{ id: 'x', title: 'X', text: 'RENAL: K < 5 & más' }]);
    expect([...u.slice(0, 2)]).toEqual([0x50, 0x4b]);
    expect(new TextDecoder().decode(u)).toContain('K &lt; 5 &amp; más');
  });
});

describe('cifrado y diferencias', () => {
  it('cifra, abre con la contraseña correcta y rechaza la incorrecta', async () => {
    const d: AppData = { ...emptyData(), patients: [patient()] };
    const s = await seal(await deriveKey('clave-segura', undefined, 100_000), d);
    expect(JSON.stringify(s)).not.toContain('Paciente');
    expect((await open<AppData>(s, 'clave-segura')).value).toEqual(d);
    await expect(open(s, 'otra-clave')).rejects.toThrow();
  });
  it('marca lo agregado', () => {
    expect(diffWords('a b', 'a c b')).toEqual([{ t: 'same', s: 'a ' }, { t: 'add', s: 'c ' }, { t: 'same', s: 'b' }]);
  });
});
