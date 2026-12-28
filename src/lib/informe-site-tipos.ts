// Tipos y utilidades del informe del Site SIN dependencias pesadas: lo importan servidor y navegador.
// (exceljs vive solo en informe-site.ts y se usa únicamente en el navegador; en el Worker falla: process.umask).

export type ActividadPayload = {
  clave: string;
  descripcion: string;
  responsable: string | null;
  horas: number;
  horas_reales: null;
  costo_hora: number;
  avance_pct: number;
  ini_prog: string | null;
  fin_prog: string | null;
  ini_real: string | null;
  fin_real: string | null;
  notas: string | null;
};
export type MaterialPayload = {
  clave: string;
  descripcion: string;
  unidad: string;
  prevista: number;
  recibida: number;
  consumida: number;
  devuelta: number;
  costo_unitario: number;
  notas: string | null;
};
export type GastoPayload = {
  clave: string;
  descripcion: string;
  responsable: string | null;
  categoria: string;
  fecha: string | null;
  previsto: number;
  real: number;
  comprobante: string | null;
  notas: string | null;
};
export type InformeSite = {
  proyecto: string;
  fechaExport: string | null;
  actividades: ActividadPayload[];
  materiales: MaterialPayload[];
  gastos: GastoPayload[];
  avisos: string[];
};

export function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
