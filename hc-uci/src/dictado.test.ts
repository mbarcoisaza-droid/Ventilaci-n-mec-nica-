import { parseDx, createEvolution, integrate } from './logic';
import { normalize, parseDate, parseDictation } from './dictado';
import { importHC } from './importar';
import { Evolution, Novedad, Patient } from './model';
import { evolutionText } from './text';

const P: Patient = { id: 'p', name: 'Demo', doc: '', birth: '1960-01-01', bed: 1, admitted: '2026-05-01', evolutions: [], novedades: [], series: [], log: [] };
const T = '2026-05-17';
const evo = (x: Partial<Evolution> = {}): Evolution => ({ ...createEvolution(P, T, 'DIA', 'x', ''), ...x });
const vals = (t: string, e = evo()) => parseDictation(t, e, T).items.find((i) => i.kind === 'valores')?.data ?? {};
const of = (t: string, kind: string, e = evo()) => parseDictation(t, e, T).items.filter((i) => i.kind === kind).map((i) => i.data);

describe('números hablados', () => {
  it.each([
    ['ciento treinta y tres sobre cincuenta y siete', '133 sobre 57'], ['nueve punto uno', '9.1'], ['cero punto treinta y cinco', '0.35'], ['siete coma cero cinco', '7.05'],
    ['trescientos sesenta y tres mil', '363000'], ['diez mil doscientos', '10200'], ['363 mil', '363000'], ['treinta y seis con cinco', '36.5'], ['menos dos', '-2'],
    ['ciento veinte ciento treinta y seis', '120 136'], ['ciento dos', '102'], ['una úlcera sacra', 'una úlcera sacra'], ['35 por ciento', '35%'], ['bien punto alerta', 'bien. alerta'],
  ])('%s', (a, b) => expect(normalize(a)).toBe(b));
  it('fechas', () => {
    expect(parseDate('ayer', T)).toBe('2026-05-16');
    expect(parseDate('14 de mayo', T)).toBe('2026-05-14');
    expect(parseDate('28 de diciembre', T)).toBe('2025-12-28');
    expect(parseDate('3/5/26', T)).toBe('2026-05-03');
  });
});

describe('dictado de signos y laboratorios', () => {
  it('sin puntuación, como lo entrega el micrófono', () => {
    const r = parseDictation('signos vitales frecuencia cardiaca 92 tensión arterial 120 sobre 60 frecuencia respiratoria 18 saturación 95 por ciento temperatura 36.5 grados dolor 3 de 10 laboratorios hemoglobina 10.5 hematocrito 32 plaquetas 280 mil leucocitos 9.800 sodio 151 potasio 4,2 cloro 116 creatinina 1.4 nitrógeno ureico 28 proteína c reactiva 4.2 glucometrías 118 140 133 balance negativo de 410 acumulado 900', evo(), T);
    expect(r.rest).toEqual([]);
    expect(r.items).toHaveLength(1);
    expect(r.items[0].data).toEqual({ fc: '92', tas: '120', tad: '60', fr: '18', sat: '95', temp: '36.5', dolor: '3', hb: '10.5', hto: '32', plaq: '280000', leu: '9.800', na: '151', k: '4,2', cl: '116', cr: '1.4', bun: '28', pcr: '4.2', gluco: '118-140-133', bal: '-410', balAc: '900' });
  });
  it('con números en palabras', () => {
    expect(vals('tensión arterial ciento veinte sobre sesenta, media de ochenta, sodio ciento cincuenta y uno, potasio cuatro punto dos')).toEqual({ tas: '120', tad: '60', tam: '80', na: '151', k: '4.2' });
  });
  it('ventilación', () => {
    expect(vals('modo presión soporte de 12, FiO2 al 35%, PEEP de 8, volumen corriente 420')).toEqual({ modo: 'Presión Soporte', ps: '12', fio2: '35', peep: '8', vt: '420' });
    expect(vals('fio dos treinta y cinco peep ocho')).toEqual({ fio2: '35', peep: '8' });
    expect(vals('presión de soporte 10')).toEqual({ ps: '10' });
  });
  it('abreviaturas y barra', () => expect(vals('TA 118/64 FC 80 FR 20 Na 140 K 3.9 Cr 0.8')).toEqual({ tas: '118', tad: '64', fc: '80', fr: '20', na: '140', k: '3.9', cr: '0.8' }));
  it('si se corrige al hablar vale lo último', () => expect(vals('sodio 150, sodio 151')).toEqual({ na: '151' }));
  it('un dato sin número no se inventa', () => {
    const r = parseDictation('sodio pendiente', evo(), T);
    expect(r.items).toEqual([]);
    expect(r.rest.join(' ')).toMatch(/sodio.*pendiente/);
  });
  it('dren existente, llenado capilar y diuresis', () => {
    const e = evo({ drains: [{ id: 'd', name: 'Blake', cc: '' }] });
    expect(of('dren 60 cc', 'dren', e)).toEqual([{ name: 'Blake', cc: '60' }]);
    expect(of('dren de blake con 45 centímetros', 'dren', e)).toEqual([{ name: 'Blake', cc: '45' }]);
    expect(vals('llenado capilar menor a 2 segundos, diuresis espontánea en pañal, balance 200')).toEqual({ llenadoC: 'menor a 2 segundos', diuresis: 'Diuresis espontánea en pañal', bal: '200' });
  });
});

describe('dictado de texto y eventos', () => {
  it('examen por sistemas; reemplaza lo copiado de ayer', () => {
    const e = evo({ values: { neuroEx: 'Somnoliento.' }, unconfirmed: ['neuroEx'] });
    const r = of('abdomen blando no doloroso. neurológico alerta y tranquilo, sin déficit. murmullo vesicular presente', 'texto', e);
    expect(r).toContainEqual({ section: 'gastro', text: 'Abdomen blando no doloroso.' });
    expect(r.find((x) => x.section === 'neuro')).toMatchObject({ mode: 'reemplazar' });
    expect(r.find((x) => x.section === 'neuro')!.text).toMatch(/^Alerta y tranquilo, sin déficit/);
  });
  it('clasifica frases sueltas y devuelve lo que no reconoce', () => {
    const r = parseDictation('familiar refiere que durmió bien. murmullo vesicular presente. llamar a la EPS', evo(), T);
    expect(r.items.map((i) => i.data.section)).toEqual(['subjetivo', 'resp']);
    expect(r.rest).toEqual(['llamar a la EPS']);
  });
  it('la pausa cierra el examen: la frase siguiente no se archiva allí', () => {
    const r = parseDictation('abdomen blando\nllamar a la EPS\nneurológico\nalerta, orientado\nsodio 140\nfirmar consentimiento', evo(), T);
    expect(r.rest).toEqual(['llamar a la EPS', 'firmar consentimiento']);
    expect(r.items.filter((i) => i.kind === 'texto').map((i) => i.data.text)).toEqual(['Abdomen blando.', 'Alerta, orientado.']);
  });
  it('en el análisis los números son texto hasta la siguiente pausa', () => {
    const r = parseDictation('análisis persiste con sodio de 151 en descenso, continúa agua libre\npotasio 4', evo(), T);
    expect(r.items.find((i) => i.kind === 'texto')!.data.text).toBe('Persiste con sodio de 151 en descenso, continúa agua libre.');
    expect(r.items.find((i) => i.kind === 'valores')!.data).toEqual({ k: '4' });
  });
  it('antibióticos', () => {
    const e = evo({ abx: [{ id: 'v', name: 'Vancomicina', dose: '', start: '2026-05-10', end: '', status: 'activo' }] });
    expect(of('se inicia oxacilina 2 gramos cada 4 horas. se suspende vancomicina', 'abx', e)).toEqual([
      { action: 'iniciar', name: 'Oxacilina', dose: '2 gramos cada 4 horas', date: T }, { action: 'suspender', name: 'Vancomicina', target: 'v', date: T },
    ]);
    expect(of('inicia vía oral', 'abx')).toEqual([]);
  });
  it('cultivos', () => {
    expect(of('hemocultivos del 14 de mayo negativos', 'cultivo')).toEqual([{ date: '2026-05-14', sample: 'Hemocultivos', result: 'Negativos' }]);
    expect(of('cultivo de secreción orotraqueal positivo para klebsiella pneumoniae resistente a meropenem', 'cultivo')).toEqual([{ date: T, sample: 'Cultivo de secreción orotraqueal', result: 'Positivo', germ: 'Klebsiella pneumoniae', sens: 'resistente a meropenem' }]);
  });
  it('imágenes, procedimientos, pendientes y diagnósticos', () => {
    expect(of('radiografía de tórax con derrame pleural bilateral. fibrobroncoscopia de ayer sin estenosis', 'evento')).toEqual([
      { kind: 'Imagen', date: T, text: 'Radiografía de tórax con derrame pleural bilateral' }, { kind: 'Procedimiento', date: '2026-05-16', text: 'Fibrobroncoscopia sin estenosis' },
    ]);
    expect(of('pendiente radiografía de control', 'pendiente')).toEqual([{ text: 'Radiografía de control' }]);
    const e = evo({ dx: parseDx('1. Neumonía basal\n2. Fibrilación auricular') });
    expect(of('diagnóstico nuevo neumotórax derecho', 'dx', e)).toEqual([{ action: 'agregar', text: 'Neumotórax derecho' }]);
    expect(of('diagnóstico resuelto fibrilación auricular', 'dx', e)).toMatchObject([{ action: 'resolver', target: e.dx[1].id }]);
  });
  it('llega al documento con el formato de la HC', () => {
    const e = evo();
    const novs: Novedad[] = parseDictation('frecuencia cardiaca 92 tensión arterial 120 sobre 60 sodio 151 plaquetas 280 mil abdomen blando', e, T).items.map((i) => ({ ...i, at: T + 'T09:00', by: 'x', status: 'pendiente' }));
    const t = evolutionText(P, integrate(e, novs).evolution);
    expect(t).toContain('CARDIOVASCULAR: Frecuencia cardiaca: 92 latidos por minuto. Tensión arterial: 120/60 mmHg. Tensión arterial media: 80 mmHg.');
    expect(t).toContain('GASTROINTESTINAL: Abdomen blando.');
    expect(t).toContain('Plaquetas: 280.000');
    expect(t).toContain('- Sodio: 151');
  });
});

// evolución inventada, con el mismo estilo de redacción que se pega desde el hospital
const HC = `EVOLUCION UNIDAD DE CUIDADOS INTENSIVOS DIA - 16.05.2026
PACIENTE DEMO FICTICIO, EDAD: 58 AÑOS, C.C: 00000000

DIAGNÓSTICOS:
1.Peritonitis secundaria
1.1 Síndrome de hipertensión
abdominal.
2.Neumonía asociada al ventilador

ANTECEDENTES: Hipotiroidismo

PROBLEMAS: Ventilación mecánica / anemia

SUBJETIVO: Familiar lo ve mejor.

OBJETIVO: En aceptables condiciones en
rehabilitación pulmonar.

CARDIOVASCULAR: Frecuencia cardiaca: 90/latidos por minuto Tensión
arterial: 120/60 mmHg Tensión arterial media: 80 mmHg
Ritmo sinusal en visoscopio. Llenado capilar menor a 2 segundos.

RESPIRATORIO: Modo Presión Soporte, Frecuencia respiratoria:
20/respiraciones por minuto Saturación de Oxígeno: 97% Fracción
Inspirada de Oxígeno: 0.30 PEEP: 8  //Murmullo
vesicular presente, sin ruidos sobreagregados.

GASTROINTESTINAL: Abdomen blando depresible, sin signos de irritación
peritoneal. -Dren Blake 60 cc -Vía oral 100
cc -Diben 30 cc/hr

HEMATOLÓGICO: Sin evidencia de sangrado.
- Hemoglobina: 10.1 Hematocrito: 31.4% Plaquetas: 250.000

INFECCIOSO: Temperatura: 36.4°C
- Leucocitos: 9.200 Neutrófilos: 6.290 Linfocitos: 2.120//PCR:5.4
MICROBIOLOGÍA RECIENTE:
-10.05.2026 Hemocultivos negativos: Cultivo secreción
orotraqueal: Staphylococcus aureus sensible
-08.05.2026 Hemocultivos negativos
ANTIBIÓTICO
Meropenem fecha inicio: 10.05.2026 - Activo
Vancomicina Fecha inicio: 10.05.2026 - 11.05.2026
Oxacilina inicia 12.05.26 activo

RENAL: Diuresis espontánea en pañal, balance 200 cc, balance acumulado
-125 cc
- Sodio:148 Cloro:112 Potasio:3.9// Nitrógeno Ureico:29.8
Creatinina:1.1

METABÓLICO: Glucometrías: 126-131-117 mg/dl./Dextrosa al 5% a 10
cc/hr

EXTREMIDADES: Sin edemas, pulsos periféricos presente, llenado capilar
3 segundos. Úlcera sacra cubierta.

NEUROLÓGICO: Alerta, sin déficit neurológico.

ESCALA ANÁLOGA DE DOLOR: 2/10.


ANÁLISIS Y PLAN:
Paciente en destete ventilatorio
prolongado.

Continúa en la unidad.

Dr. Demo Ficticio - Cirujano/Intensivista
Persona Demo - Residente Medicina urgencias`;

describe('pegar una HC existente', () => {
  const r = importHC(HC, T);
  it('identificación, diagnósticos y firmas', () => {
    expect(r).toMatchObject({ name: 'PACIENTE DEMO FICTICIO', doc: '00000000', age: '58', date: '2026-05-16', shift: 'DIA' });
    expect(r.evo.dx!.map((d) => [d.level, d.text])).toEqual([[0, 'Peritonitis secundaria'], [1, 'Síndrome de hipertensión abdominal.'], [0, 'Neumonía asociada al ventilador']]);
    expect(r.evo.signers).toEqual(['Dr. Demo Ficticio - Cirujano/Intensivista', 'Persona Demo - Residente Medicina urgencias']);
  });
  it('valores y textos por sistema', () => {
    expect(r.evo.values).toEqual({
      antecedentes: 'Hipotiroidismo', problemas: 'Ventilación mecánica / anemia', subjetivo: 'Familiar lo ve mejor.', objetivo: 'En aceptables condiciones en rehabilitación pulmonar.',
      fc: '90', tas: '120', tad: '60', tam: '80', ritmo: 'Ritmo sinusal en visoscopio', llenadoC: 'menor a 2 segundos',
      modo: 'Presión Soporte', fr: '20', sat: '97', fio2: '0.30', peep: '8', respEx: 'Murmullo vesicular presente, sin ruidos sobreagregados.',
      gastroEx: 'Abdomen blando depresible, sin signos de irritación peritoneal.', oral: '100', enteral: 'Diben', enteralMl: '30',
      hematoEx: 'Sin evidencia de sangrado.', hb: '10.1', hto: '31.4', plaq: '250.000', temp: '36.4', leu: '9.200', neu: '6.290', lin: '2.120', pcr: '5.4',
      diuresis: 'Diuresis espontánea en pañal', bal: '200', balAc: '-125', na: '148', cl: '112', k: '3.9', bun: '29.8', cr: '1.1',
      gluco: '126-131-117', metab: 'Dextrosa al 5% a 10 cc/hr', llenadoE: '3 segundos', extEx: 'Sin edemas, pulsos periféricos presente. Úlcera sacra cubierta.', neuroEx: 'Alerta, sin déficit neurológico.', dolor: '2',
      analisis: 'Paciente en destete ventilatorio prolongado.\n\nContinúa en la unidad.',
    });
  });
  it('microbiología, antibióticos y drenes', () => {
    expect(r.evo.micro!.map((m) => [m.date, m.result])).toEqual([['2026-05-10', 'Hemocultivos negativos: Cultivo secreción orotraqueal: Staphylococcus aureus sensible'], ['2026-05-08', 'Hemocultivos negativos']]);
    expect(r.evo.abx!.map((a) => [a.name, a.start, a.end, a.status])).toEqual([['Meropenem', '2026-05-10', '', 'activo'], ['Vancomicina', '2026-05-10', '2026-05-11', 'finalizado'], ['Oxacilina', '2026-05-12', '', 'activo']]);
    expect(r.evo.drains!.map((d) => [d.name, d.cc])).toEqual([['Blake', '60']]);
  });
  it('lo que exporta la app se puede volver a pegar', () => {
    const e = evo({ ...r.evo, date: '2026-05-16' });
    const back = importHC(evolutionText({ ...P, name: r.name }, e), T);
    expect(back.evo.values).toEqual({ ...r.evo.values, metab: 'Dextrosa al 5% a 10 cc/hr' });
  });
});
