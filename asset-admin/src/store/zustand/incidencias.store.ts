// La lista de tareas de soporte: incidencias abiertas, su detalle y los cambios que se les hacen.
import { create } from "zustand";
import { incidenciasService } from "@/store/services/incidencias.service";
import { mensajeDe } from "@/utils/api";
import type {
  IIncidencia,
  IIncidenciaCambio,
  IIncidenciaDetalle,
  IIncidenciaNueva,
  IIncidenciasFiltro,
  IIncidenciasResponse,
} from "@/store/interfaces/soporte.interface";

interface IIncidenciasState {
  lista: IIncidenciasResponse;
  detalle: IIncidenciaDetalle | null;
  onLoading: boolean;
  onSaving: boolean;
  error: string;
  incidenciasListar: (f: IIncidenciasFiltro) => Promise<void>;
  incidenciasVer: (id: number) => Promise<void>;
  incidenciasCrear: (b: IIncidenciaNueva) => Promise<IIncidencia | null>;
  incidenciasCambiar: (id: number, b: IIncidenciaCambio) => Promise<void>;
  incidenciasAnotar: (id: number, texto: string) => Promise<boolean>;
}

const VACIA: IIncidenciasResponse = { items: [], conteo: { nueva: 0, en_curso: 0, resuelta: 0 } };

export const useIncidenciasStore = create<IIncidenciasState>((set) => {
  /** cargando → llamar → guardar, o el error de la API */
  const cargar = async (fn: () => Promise<Partial<IIncidenciasState>>) => {
    set({ onLoading: true, error: "" });
    try {
      set({ ...(await fn()), onLoading: false });
    } catch (e) {
      set({ onLoading: false, error: mensajeDe(e) });
    }
  };
  /** guardar un cambio: devuelve lo que salió, o null si falló (el error queda en el store) */
  const guardar = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    set({ onSaving: true, error: "" });
    try {
      const r = await fn();
      set({ onSaving: false });
      return r;
    } catch (e) {
      set({ onSaving: false, error: mensajeDe(e) });
      return null;
    }
  };
  return {
    lista: VACIA,
    detalle: null,
    onLoading: false,
    onSaving: false,
    error: "",
    incidenciasListar: (f) => cargar(async () => ({ lista: await incidenciasService.getLista(f) })),
    incidenciasVer: (id) => cargar(async () => ({ detalle: await incidenciasService.getUna(id) })),
    incidenciasCrear: (b) => guardar(() => incidenciasService.crear(b)),
    incidenciasCambiar: async (id, b) => {
      const d = await guardar(() => incidenciasService.cambiar(id, b));
      if (d) set({ detalle: d });
    },
    incidenciasAnotar: async (id, texto) => {
      const d = await guardar(() => incidenciasService.anotar(id, texto));
      if (d) set({ detalle: d });
      return !!d;
    },
  };
});
