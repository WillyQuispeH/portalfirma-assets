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
  ICredencialesPortalfirma,
  IIntegracionesUsuario,
  IUsuario,
} from "@/store/interfaces/soporte.interface";

interface ISoporteState {
  corredoras: ICorredora[];
  usuarios: IUsuario[];
  conversaciones: IConversacionResumen[];
  conversacion: IConversacion | null;
  hilos: IHilosResponse | null;
  acciones: IAccion[];
  integracionesUsuario: IIntegracionesUsuario | null;
  onSaving: boolean;
  aviso: string;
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
  soporteIntegracionesUsuario: (usuarioId: string) => Promise<void>;
  /** cambios en las integraciones del usuario: true si se guardó */
  soportePfUsuario: (usuarioId: string, userId: string | null) => Promise<boolean>;
  soportePfCredenciales: (usuarioId: string, c: ICredencialesPortalfirma) => Promise<boolean>;
  soportePfQuitarCredenciales: (usuarioId: string) => Promise<boolean>;
  soporteWaVincular: (usuarioId: string, telefono: string) => Promise<boolean>;
  soporteWaDesvincular: (usuarioId: string) => Promise<boolean>;
  soporteQuitarConexion: (usuarioId: string, proveedor: string) => Promise<boolean>;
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
  /** guarda un cambio de integraciones: deja la respuesta (lo actualizado), el aviso o el error */
  const guardar = async (fn: () => Promise<IIntegracionesUsuario>, aviso: string) => {
    set({ onSaving: true, error: "", aviso: "" });
    try {
      set({ integracionesUsuario: await fn(), onSaving: false, aviso });
      return true;
    } catch (e) {
      set({ onSaving: false, error: mensajeDe(e) });
      return false;
    }
  };
  return {
    corredoras: [],
    usuarios: [],
    conversaciones: [],
    conversacion: null,
    hilos: null,
    acciones: [],
    integracionesUsuario: null,
    onSaving: false,
    aviso: "",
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
    soporteIntegracionesUsuario: (u) => cargar(async () => ({ integracionesUsuario: await soporteService.getIntegracionesUsuario(u), aviso: "" })),
    soportePfUsuario: (u, userId) => guardar(() => soporteService.pfUsuario(u, userId), userId ? "Usuario de Portalfirma guardado." : "Usuario de Portalfirma quitado."),
    soportePfCredenciales: (u, c) => guardar(() => soporteService.pfCredenciales(u, c), "Credenciales propias guardadas (se probaron con Portalfirma)."),
    soportePfQuitarCredenciales: (u) => guardar(() => soporteService.pfQuitarCredenciales(u), "Ahora usa las credenciales de la corredora."),
    soporteWaVincular: (u, t) => guardar(() => soporteService.waVincular(u, t), "Celular vinculado."),
    soporteWaDesvincular: (u) => guardar(() => soporteService.waDesvincular(u), "Celular desvinculado."),
    soporteQuitarConexion: (u, p) => guardar(() => soporteService.quitarConexion(u, p), "Conexión quitada: el usuario debe volver a conectarla."),
  };
});
