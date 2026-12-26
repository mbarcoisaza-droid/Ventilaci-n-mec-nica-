/** Tipos y esquema de campos de la evolución de UCI. */

export type SectionId =
  | 'antecedentes' | 'problemas' | 'subjetivo' | 'objetivo' | 'cardio' | 'resp' | 'gastro' | 'hemato'
  | 'infeccioso' | 'renal' | 'metabolico' | 'extremidades' | 'neuro' | 'dolor' | 'analisis';

/**
 * Qué ocurre con el campo al crear la evolución del día siguiente:
 * blank   = queda en blanco y el valor anterior se muestra solo como referencia
 * keep    = se conserva
 * confirm = se copia marcado «Sin confirmar»
 */
export type Carry = 'blank' | 'keep' | 'confirm';

export interface Field {
  key: string;
  label: string;
  section: SectionId;
  carry: Carry;
  type: 'num' | 'int' | 'text' | 'area';
  unit?: string;
  /** rango de referencia (editable en Configuración) */
  ref?: [number, number];
  /** límites de plausibilidad: fuera de ellos, probable error de digitación */
  ok?: [number, number];
  options?: string[];
  /** texto del botón «Examen normal» */
  normal?: string;
  trend?: boolean;
}

export const SECTIONS: { id: SectionId; title: string }[] = [
  { id: 'antecedentes', title: 'Antecedentes' },
  { id: 'problemas', title: 'Problemas activos' },
  { id: 'subjetivo', title: 'Subjetivo' },
  { id: 'objetivo', title: 'Objetivo' },
  { id: 'cardio', title: 'Cardiovascular' },
  { id: 'resp', title: 'Respiratorio' },
  { id: 'gastro', title: 'Gastrointestinal' },
  { id: 'hemato', title: 'Hematológico' },
  { id: 'infeccioso', title: 'Infeccioso' },
  { id: 'renal', title: 'Renal' },
  { id: 'metabolico', title: 'Metabólico' },
  { id: 'extremidades', title: 'Extremidades y piel' },
  { id: 'neuro', title: 'Neurológico' },
  { id: 'dolor', title: 'Escala análoga de dolor' },
  { id: 'analisis', title: 'Análisis y plan' },
];

const LLENADO = ['menor a 2 segundos', '2 segundos', '3 segundos', '4 segundos', 'mayor a 4 segundos'];

export const FIELDS: Field[] = [
  { key: 'antecedentes', label: 'Antecedentes', section: 'antecedentes', carry: 'keep', type: 'area' },
  { key: 'problemas', label: 'Problemas (separados por /)', section: 'problemas', carry: 'confirm', type: 'area' },
  { key: 'subjetivo', label: 'Subjetivo', section: 'subjetivo', carry: 'blank', type: 'area' },
  { key: 'objetivo', label: 'Estado general', section: 'objetivo', carry: 'confirm', type: 'area' },

  { key: 'fc', label: 'Frecuencia cardiaca', section: 'cardio', carry: 'blank', type: 'num', unit: 'lpm', ref: [60, 100], ok: [20, 260], trend: true },
  { key: 'tas', label: 'TA sistólica', section: 'cardio', carry: 'blank', type: 'num', unit: 'mmHg', ref: [90, 140], ok: [30, 300] },
  { key: 'tad', label: 'TA diastólica', section: 'cardio', carry: 'blank', type: 'num', unit: 'mmHg', ref: [50, 90], ok: [10, 200] },
  { key: 'tam', label: 'TA media', section: 'cardio', carry: 'blank', type: 'num', unit: 'mmHg', ref: [65, 110], ok: [20, 230], trend: true },
  { key: 'vaso', label: 'Vasopresores / inotrópicos y dosis', section: 'cardio', carry: 'blank', type: 'text' },
  { key: 'ritmo', label: 'Ritmo', section: 'cardio', carry: 'confirm', type: 'text', options: ['Ritmo sinusal', 'Fibrilación auricular', 'Ritmo de marcapasos'] },
  { key: 'llenadoC', label: 'Llenado capilar', section: 'cardio', carry: 'confirm', type: 'text', options: LLENADO },
  { key: 'cardioEx', label: 'Examen', section: 'cardio', carry: 'confirm', type: 'area', normal: 'Ruidos cardiacos rítmicos, sin soplos.' },

  { key: 'modo', label: 'Modo ventilatorio / soporte', section: 'resp', carry: 'blank', type: 'text', options: ['Presión Soporte', 'Presión Control', 'Volumen Control', 'SIMV', 'Máscara por traqueostomía', 'Cánula nasal', 'Cánula de alto flujo', 'Ventilación no invasiva', 'Aire ambiente'] },
  { key: 'fr', label: 'Frecuencia respiratoria', section: 'resp', carry: 'blank', type: 'num', unit: 'rpm', ref: [12, 25], ok: [4, 80], trend: true },
  { key: 'sat', label: 'SatO2', section: 'resp', carry: 'blank', type: 'num', unit: '%', ref: [90, 100], ok: [30, 100], trend: true },
  { key: 'fio2', label: 'FiO2 (0.35 o 35)', section: 'resp', carry: 'blank', type: 'num', ok: [0.21, 1], trend: true },
  { key: 'peep', label: 'PEEP', section: 'resp', carry: 'blank', type: 'num', unit: 'cmH2O', ok: [0, 30], trend: true },
  { key: 'ps', label: 'Presión soporte', section: 'resp', carry: 'blank', type: 'num', unit: 'cmH2O', ok: [0, 45] },
  { key: 'vt', label: 'Volumen corriente', section: 'resp', carry: 'blank', type: 'num', unit: 'cc', ok: [80, 1200] },
  { key: 'via', label: 'Vía aérea', section: 'resp', carry: 'confirm', type: 'text', options: ['Tubo orotraqueal', 'Traqueostomía', 'Vía aérea natural'] },
  { key: 'ph', label: 'pH', section: 'resp', carry: 'blank', type: 'num', ref: [7.35, 7.45], ok: [6.6, 7.9], trend: true },
  { key: 'pco2', label: 'PaCO2', section: 'resp', carry: 'blank', type: 'num', unit: 'mmHg', ref: [35, 45], ok: [8, 180], trend: true },
  { key: 'pao2', label: 'PaO2', section: 'resp', carry: 'blank', type: 'num', unit: 'mmHg', ok: [20, 600] },
  { key: 'hco3', label: 'HCO3', section: 'resp', carry: 'blank', type: 'num', unit: 'mEq/L', ref: [22, 26], ok: [2, 60] },
  { key: 'lactato', label: 'Lactato', section: 'resp', carry: 'blank', type: 'num', unit: 'mmol/L', ref: [0, 2], ok: [0, 35], trend: true },
  { key: 'respEx', label: 'Examen', section: 'resp', carry: 'confirm', type: 'area', normal: 'Murmullo vesicular presente, sin ruidos sobreagregados.' },

  { key: 'gastroEx', label: 'Examen', section: 'gastro', carry: 'confirm', type: 'area', normal: 'Abdomen blando, depresible, no doloroso a la palpación, sin signos de irritación peritoneal.' },
  { key: 'oral', label: 'Vía oral', section: 'gastro', carry: 'blank', type: 'num', unit: 'cc', ok: [0, 6000] },
  { key: 'enteral', label: 'Nutrición enteral (fórmula)', section: 'gastro', carry: 'confirm', type: 'text' },
  { key: 'enteralMl', label: 'Velocidad de nutrición', section: 'gastro', carry: 'blank', type: 'num', unit: 'cc/h', ok: [0, 200] },

  { key: 'hematoEx', label: 'Sangrado', section: 'hemato', carry: 'confirm', type: 'area', normal: 'Sin evidencia de sangrado.' },
  { key: 'hb', label: 'Hemoglobina', section: 'hemato', carry: 'blank', type: 'num', unit: 'g/dL', ref: [12, 17], ok: [2, 25], trend: true },
  { key: 'hto', label: 'Hematocrito', section: 'hemato', carry: 'blank', type: 'num', unit: '%', ref: [36, 50], ok: [6, 75] },
  { key: 'plaq', label: 'Plaquetas', section: 'hemato', carry: 'blank', type: 'int', unit: '/mm³', ref: [150000, 450000], ok: [1000, 2500000], trend: true },

  { key: 'temp', label: 'Temperatura', section: 'infeccioso', carry: 'blank', type: 'num', unit: '°C', ref: [36, 37.9], ok: [28, 43], trend: true },
  { key: 'leu', label: 'Leucocitos', section: 'infeccioso', carry: 'blank', type: 'int', unit: '/mm³', ref: [4000, 11000], ok: [100, 200000], trend: true },
  { key: 'neu', label: 'Neutrófilos', section: 'infeccioso', carry: 'blank', type: 'int', unit: '/mm³', ref: [1500, 7500], ok: [0, 190000] },
  { key: 'lin', label: 'Linfocitos', section: 'infeccioso', carry: 'blank', type: 'int', unit: '/mm³', ref: [1000, 4500], ok: [0, 190000] },
  { key: 'pcr', label: 'PCR', section: 'infeccioso', carry: 'blank', type: 'num', ok: [0, 700], trend: true },

  { key: 'diuresis', label: 'Diuresis', section: 'renal', carry: 'blank', type: 'text' },
  { key: 'bal', label: 'Balance 24 h', section: 'renal', carry: 'blank', type: 'num', unit: 'cc', ok: [-15000, 15000], trend: true },
  { key: 'balAc', label: 'Balance acumulado', section: 'renal', carry: 'blank', type: 'num', unit: 'cc', ok: [-60000, 60000] },
  { key: 'na', label: 'Sodio', section: 'renal', carry: 'blank', type: 'num', unit: 'mEq/L', ref: [135, 145], ok: [95, 200], trend: true },
  { key: 'cl', label: 'Cloro', section: 'renal', carry: 'blank', type: 'num', unit: 'mEq/L', ref: [98, 107], ok: [60, 160] },
  { key: 'k', label: 'Potasio', section: 'renal', carry: 'blank', type: 'num', unit: 'mEq/L', ref: [3.5, 5], ok: [1.2, 10], trend: true },
  { key: 'bun', label: 'Nitrógeno ureico', section: 'renal', carry: 'blank', type: 'num', unit: 'mg/dL', ref: [7, 20], ok: [1, 250], trend: true },
  { key: 'cr', label: 'Creatinina', section: 'renal', carry: 'blank', type: 'num', unit: 'mg/dL', ref: [0.6, 1.3], ok: [0.1, 25], trend: true },

  { key: 'gluco', label: 'Glucometrías (separadas por -)', section: 'metabolico', carry: 'blank', type: 'text', unit: 'mg/dl' },
  { key: 'metab', label: 'Insulina, dextrosa y otras infusiones', section: 'metabolico', carry: 'confirm', type: 'text' },

  { key: 'llenadoE', label: 'Llenado capilar', section: 'extremidades', carry: 'confirm', type: 'text', options: LLENADO },
  { key: 'extEx', label: 'Edemas, pulsos, úlceras y curaciones', section: 'extremidades', carry: 'confirm', type: 'area', normal: 'Sin edemas, pulsos periféricos presentes.' },

  { key: 'neuroEx', label: 'Examen', section: 'neuro', carry: 'confirm', type: 'area', normal: 'Alerta, tranquilo en el momento de la valoración, sin déficit neurológico.' },
  { key: 'sedacion', label: 'Sedación / analgesia', section: 'neuro', carry: 'blank', type: 'text' },
  { key: 'rass', label: 'RASS', section: 'neuro', carry: 'blank', type: 'num', ok: [-5, 4] },
  { key: 'cam', label: 'CAM-ICU', section: 'neuro', carry: 'blank', type: 'text', options: ['Negativo', 'Positivo', 'No valorable'] },

  { key: 'dolor', label: 'Dolor (0 a 10)', section: 'dolor', carry: 'blank', type: 'num', ok: [0, 10] },
  { key: 'analisis', label: 'Análisis y plan', section: 'analisis', carry: 'confirm', type: 'area' },
];

export const FIELD: Record<string, Field> = Object.fromEntries(FIELDS.map((f) => [f.key, f]));
export const fieldsOf = (s: SectionId) => FIELDS.filter((f) => f.section === s);
export const sectionTitle = (s: string) => SECTIONS.find((x) => x.id === s)?.title ?? (s === 'dx' ? 'Diagnósticos' : s);

/** Origen de un dato integrado desde Novedades. */
export interface Mark { at: string; by: string; nov: string }

export interface Dx { id: string; level: 0 | 1; text: string; resolved?: boolean; mark?: Mark }
export interface Micro { id: string; date: string; sample: string; result: string; germ: string; sens: string; mark?: Mark }
export type AbxStatus = 'activo' | 'suspendido' | 'completado' | 'finalizado';
export interface Abx { id: string; name: string; dose: string; start: string; end: string; status: AbxStatus; mark?: Mark }
export interface Drain { id: string; name: string; cc: string; mark?: Mark }
export type EventKind = 'Procedimiento' | 'Imagen' | 'Interconsulta';
export interface Ev { id: string; kind: EventKind; date: string; text: string; mark?: Mark }
export interface Todo { id: string; text: string; done: boolean; mark?: Mark }
export interface Section { id: string; title: string; text: string }

export type Shift = 'DIA' | 'NOCHE';

export interface Evolution {
  id: string;
  date: string; // AAAA-MM-DD
  shift: Shift;
  status: 'borrador' | 'final';
  values: Record<string, string>;
  /** hora clínica del valor, cuando llegó desde una novedad */
  valueAt: Record<string, string>;
  marks: Record<string, Mark>;
  /** campos copiados del día anterior que nadie ha confirmado hoy */
  unconfirmed: string[];
  dx: Dx[];
  micro: Micro[];
  abx: Abx[];
  drains: Drain[];
  events: Ev[];
  todos: Todo[];
  signers: string[];
  addenda: { at: string; by: string; text: string }[];
  createdAt: string;
  createdBy: string;
  finalizedAt?: string;
  finalizedBy?: string;
  /** texto congelado al finalizar */
  frozen?: Section[];
}

export type NovKind = 'valores' | 'cultivo' | 'abx' | 'dx' | 'dren' | 'evento' | 'pendiente' | 'texto';

export interface Novedad {
  id: string;
  kind: NovKind;
  title: string;
  data: Record<string, string>;
  at: string; // ISO local AAAA-MM-DDTHH:mm
  by: string;
  status: 'pendiente' | 'integrada' | 'descartada';
  evoId?: string;
  doneAt?: string;
  doneBy?: string;
}

export interface LogEntry { at: string; by: string; action: string; what: string; from?: string; to?: string; evo?: string }
export interface Point { key: string; value: string; at: string; nov?: string; evo?: string }

export interface Patient {
  id: string;
  name: string;
  doc: string;
  birth: string;
  /** edad escrita en la HC importada, cuando no hay fecha de nacimiento */
  age?: string;
  /** dictado aún sin integrar */
  dictation?: string;
  bed: number | null;
  admitted: string;
  discharged?: string;
  dischargeNote?: string;
  evolutions: Evolution[];
  novedades: Novedad[];
  series: Point[];
  log: LogEntry[];
}

export interface Professional { id: string; name: string; role: string }

export interface AppData {
  version: 1;
  patients: Patient[];
  professionals: Professional[];
  settings: { ranges: Record<string, [number, number]>; normals: Record<string, string>; theme: 'auto' | 'claro' | 'oscuro'; voiceOk?: boolean };
}

export const BEDS = 10;

export const emptyData = (): AppData => ({
  version: 1,
  patients: [],
  professionals: [],
  settings: { ranges: {}, normals: {}, theme: 'auto' },
});

export const uid = () => crypto.randomUUID();
export const signature = (p: Professional) => (p.role ? `${p.name} - ${p.role}` : p.name);
