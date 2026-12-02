// WhatsApp de soporte: cómo conversan los clientes con los asistentes de una corredora y qué está fallando.
import { create } from "zustand";
import { whatsappService } from "@/store/services/whatsapp.service";
import { mensajeDe } from "@/utils/api";
import type { IWaCliente, IWaClienteDetalle, IWaFallo, IWaResumen } from "@/store/interfaces/soporte.interface";

interface IWhatsappState {
  resumen: IWaResumen | null;
  clientes: IWaCliente[];
  cliente: IWaClienteDetalle | null;
  fallos: IWaFallo[];
  /** el fallo que se está reintentando (para su botón) */
  reintentando: string;
  /** resultado del último reintento: se muestra arriba de la lista */
  aviso: string;
  onLoading: boolean;
  onSaving: boolean;
  error: string;
  waResumen: (corredoraId: string) => Promise<void>;
  waClientes: (corredoraId: string, q: string, filtro: "todos" | "pausados") => Promise<void>;
  waCliente: (corredoraId: string, telefono: string) => Promise<void>;
  waFallos: (corredoraId: string) => Promise<void>;
  waFalloReintentar: (corredoraId: string, id: string) => Promise<void>;
  waFalloDescartar: (corredoraId: string, id: string) => Promise<void>;
  waPausa: (corredoraId: string, telefono: string, accion: "pausar" | "reanudar", horas?: number) => Promise<boolean>;
}

export const useWhatsappStore = create<IWhatsappState>((set, get) => {
  const cargar = async (fn: () => Promise<Partial<IWhatsappState>>) => {
    set({ onLoading: true, error: "" });
    try {
      set({ ...(await fn()), onLoading: false });
    } catch (e) {
      set({ onLoading: false, error: mensajeDe(e) });
    }
  };
  return {
    resumen: null,
    clientes: [],
    cliente: null,
    fallos: [],
    reintentando: "",
    aviso: "",
    onLoading: false,
    onSaving: false,
    error: "",
    waResumen: (c) => cargar(async () => ({ resumen: await whatsappService.getResumen(c) })),
    waClientes: (c, q, f) => cargar(async () => ({ clientes: await whatsappService.getClientes(c, q, f) })),
    waCliente: (c, t) => cargar(async () => ({ cliente: await whatsappService.getCliente(c, t) })),
    waFallos: (c) => cargar(async () => ({ fallos: await whatsappService.getFallos(c) })),
    // reintentar puede tardar (el asistente vuelve a conversar y responde por WhatsApp): el botón queda ocupado hasta que termine
    waFalloReintentar: async (c, id) => {
      set({ reintentando: id, error: "", aviso: "" });
      try {
        const r = await whatsappService.reintentarFallo(c, id);
        set({ aviso: r.resuelto ? "Listo: se reintentó y el asistente ya le respondió al corredor." : `Se reintentó pero volvió a fallar: ${r.error ?? ""}` });
      } catch (e) {
        set({ error: mensajeDe(e) });
      }
      try {
        set({ fallos: await whatsappService.getFallos(c), reintentando: "" });
      } catch (e) {
        set({ reintentando: "", error: mensajeDe(e) });
      }
    },
    waFalloDescartar: async (c, id) => {
      set({ reintentando: id, error: "", aviso: "" });
      try {
        await whatsappService.descartarFallo(c, id);
        set({ fallos: await whatsappService.getFallos(c), reintentando: "" });
      } catch (e) {
        set({ reintentando: "", error: mensajeDe(e) });
      }
    },
    waPausa: async (c, t, accion, horas) => {
      set({ onSaving: true, error: "" });
      try {
        const r = await whatsappService.pausa({ corredoraId: c, telefono: t, accion, horas });
        // se refleja al instante en el detalle y en la lista, sin volver a leer la conversación
        const { cliente, clientes } = get();
        set({
          onSaving: false,
          cliente: cliente?.telefono === r.telefono ? { ...cliente, pausaHasta: r.pausaHasta } : cliente,
          clientes: clientes.map((x) => (x.telefono === r.telefono ? { ...x, pausaHasta: r.pausaHasta } : x)),
        });
        return true;
      } catch (e) {
        set({ onSaving: false, error: mensajeDe(e) });
        return false;
      }
    },
  };
});
