// Lo que soporte mira: corredoras, sus usuarios y lo que cada usuario conversó y hizo con el Agente.
import { create } from "zustand";
import { soporteService } from "@/store/services/soporte.service";
import { mensajeDe } from "@/utils/api";
import type {
  IAccion,
  IConversacion,
  IConversacionResumen,
  ICorredora,
  IHilosResponse,
  IUsuario,
} from "@/store/interfaces/soporte.interface";

interface ISoporteState {
  corredoras: ICorredora[];
  usuarios: IUsuario[];
  conversaciones: IConversacionResumen[];
  conversacion: IConversacion | null;
  hilos: IHilosResponse | null;
  acciones: IAccion[];
  onLoading: boolean;
  onError: boolean;
  error: string;
  soporteCorredoras: () => Promise<void>;
  soporteUsuarios: (corredoraId: string) => Promise<void>;
  /** pone una clave temporal (la escrita o una generada); devuelve la clave o null si falló */
  soporteCambiarClave: (usuarioId: string, clave?: string) => Promise<string | null>;
  soporteConversaciones: (usuarioId: string) => Promise<void>;
  soporteConversacion: (usuarioId: string, id: string) => Promise<void>;
  soporteHilos: (usuarioId: string) => Promise<void>;
  soporteAcciones: (usuarioId: string) => Promise<void>;
}

export const useSoporteStore = create<ISoporteState>((set) => {
  /** el ciclo de siempre: cargando → llamar → guardar, o el error de la API */
  const cargar = async (fn: () => Promise<Partial<ISoporteState>>) => {
    set({ onLoading: true, onError: false, error: "" });
    try {
      set({ ...(await fn()), onLoading: false });
    } catch (e) {
      set({ onLoading: false, onError: true, error: mensajeDe(e) });
    }
  };
  return {
    corredoras: [],
    usuarios: [],
    conversaciones: [],
    conversacion: null,
    hilos: null,
    acciones: [],
    onLoading: false,
    onError: false,
    error: "",
    soporteCorredoras: () => cargar(async () => ({ corredoras: await soporteService.getCorredoras() })),
    soporteCambiarClave: async (u, clave) => {
      set({ error: "" });
      try {
        return (await soporteService.cambiarClave(u, clave)).claveTemporal;
      } catch (e) {
        set({ error: mensajeDe(e) });
        return null;
      }
    },
    soporteUsuarios: (c) => cargar(async () => ({ usuarios: await soporteService.getUsuarios(c) })),
    soporteConversaciones: (u) => cargar(async () => ({ conversaciones: await soporteService.getConversaciones(u) })),
    soporteConversacion: (u, id) => cargar(async () => ({ conversacion: await soporteService.getConversacion(u, id) })),
    soporteHilos: (u) => cargar(async () => ({ hilos: await soporteService.getHilos(u) })),
    soporteAcciones: (u) => cargar(async () => ({ acciones: await soporteService.getRegistro(u) })),
  };
});
