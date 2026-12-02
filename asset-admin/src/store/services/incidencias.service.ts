// Llamadas HTTP de las incidencias de soporte. Sin manejo de errores: eso lo hace el store.
import { api } from "@/utils/api";
import type {
  IIncidencia,
  IIncidenciaCambio,
  IIncidenciaDetalle,
  IIncidenciaNueva,
  IIncidenciasFiltro,
  IIncidenciasResponse,
} from "@/store/interfaces/soporte.interface";

export const incidenciasService = {
  getLista: (f: IIncidenciasFiltro) =>
    api
      .get<IIncidenciasResponse>("/soporte/incidencias", {
        params: { estado: f.estado, modulo: f.modulo || undefined, responsable: f.responsable || undefined, q: f.q?.trim() || undefined },
      })
      .then((r) => r.data),
  getUna: (id: number) => api.get<IIncidenciaDetalle>(`/soporte/incidencias/${id}`).then((r) => r.data),
  crear: (b: IIncidenciaNueva) => api.post<IIncidencia>("/soporte/incidencias", b).then((r) => r.data),
  cambiar: (id: number, b: IIncidenciaCambio) => api.patch<IIncidenciaDetalle>(`/soporte/incidencias/${id}`, b).then((r) => r.data),
  anotar: (id: number, texto: string) => api.post<IIncidenciaDetalle>(`/soporte/incidencias/${id}/notas`, { texto }).then((r) => r.data),
};
