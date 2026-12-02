// Llamadas HTTP del WhatsApp de soporte. Sin manejo de errores: eso lo hace el store.
import { api } from "@/utils/api";
import type { IWaCliente, IWaClienteDetalle, IWaFallo, IWaResumen } from "@/store/interfaces/soporte.interface";

export const whatsappService = {
  getResumen: (corredoraId: string) => api.get<IWaResumen>("/soporte/wa/resumen", { params: { corredoraId } }).then((r) => r.data),
  getClientes: (corredoraId: string, q: string, filtro: "todos" | "pausados") =>
    api.get<IWaCliente[]>("/soporte/wa/clientes", { params: { corredoraId, q: q.trim() || undefined, filtro } }).then((r) => r.data),
  getCliente: (corredoraId: string, telefono: string) =>
    api.get<IWaClienteDetalle>(`/soporte/wa/clientes/${encodeURIComponent(telefono)}`, { params: { corredoraId } }).then((r) => r.data),
  getFallos: (corredoraId: string) => api.get<IWaFallo[]>("/soporte/wa/fallos", { params: { corredoraId } }).then((r) => r.data),
  reintentarFallo: (corredoraId: string, id: string) =>
    api.post<{ resuelto: boolean; error: string | null }>(`/soporte/wa/fallos/${id}/reintentar`, { corredoraId }).then((r) => r.data),
  descartarFallo: (corredoraId: string, id: string) => api.post<{ ok: boolean }>(`/soporte/wa/fallos/${id}/descartar`, { corredoraId }).then((r) => r.data),
  pausa: (b: { corredoraId: string; telefono: string; accion: "pausar" | "reanudar"; horas?: number }) =>
    api.post<{ telefono: string; pausaHasta: string | null }>("/soporte/wa/pausa", b).then((r) => r.data),
};
