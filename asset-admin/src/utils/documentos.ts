// Estados de los documentos enviados a firmar (tabla firmas de la API).
export const ESTADOS_DOC: [string, string][] = [
  ["en_firma", "En firma"],
  ["firmado", "Firmado"],
  ["pendiente_pago", "Pendiente de pago"],
  ["rechazado", "Rechazado"],
  ["anulado", "Anulado"],
];

export const textoDoc = (e: string) => ESTADOS_DOC.find(([k]) => k === e)?.[1] ?? e;

export const tonoDoc = (e: string) =>
  e === "firmado" ? "verde" : e === "en_firma" ? "amarillo" : e === "pendiente_pago" ? "indigo" : e === "rechazado" || e === "anulado" ? "rojo" : "gris";
