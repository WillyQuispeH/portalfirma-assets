// Interfaz pública de las incidencias para los componentes (no importan el store directo).
import { useIncidenciasStore } from "@/store/zustand/incidencias.store";

export function useIncidencias() {
  const lista = useIncidenciasStore((s) => s.lista);
  const detalle = useIncidenciasStore((s) => s.detalle);
  const onLoading = useIncidenciasStore((s) => s.onLoading);
  const onSaving = useIncidenciasStore((s) => s.onSaving);
  const error = useIncidenciasStore((s) => s.error);
  const incidenciasListar = useIncidenciasStore((s) => s.incidenciasListar);
  const incidenciasVer = useIncidenciasStore((s) => s.incidenciasVer);
  const incidenciasCrear = useIncidenciasStore((s) => s.incidenciasCrear);
  const incidenciasCambiar = useIncidenciasStore((s) => s.incidenciasCambiar);
  const incidenciasAnotar = useIncidenciasStore((s) => s.incidenciasAnotar);
  return { lista, detalle, onLoading, onSaving, error, incidenciasListar, incidenciasVer, incidenciasCrear, incidenciasCambiar, incidenciasAnotar };
}
