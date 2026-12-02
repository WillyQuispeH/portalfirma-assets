import type { TEstadoPlantilla, TTipoFirma } from "@/store/interfaces/admin.interface";

export const TIPO_FIRMA: Record<TTipoFirma, string> = {
  simple: "Firma simple",
  avanzada: "Firma avanzada",
  visada: "Firma visada",
  enrolada: "Firma enrolada",
};
export const TIPOS_FIRMA: [TTipoFirma, string][] = Object.entries(TIPO_FIRMA) as [TTipoFirma, string][];
export const TRAMITES: [string, string][] = [["none", "Sin trámite"], ["legalization", "Con legalización notarial"]];

export const ESTADO_PLANTILLA: Record<TEstadoPlantilla, string> = { aprobada: "Aprobada", borrador: "Borrador", revisar: "Revisar" };
export const TONO_PLANTILLA = { aprobada: "verde", borrador: "amarillo", revisar: "rojo" } as const;

/** abre un PDF que llegó en base64 en otra pestaña */
export function abrirPdf(base64: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
