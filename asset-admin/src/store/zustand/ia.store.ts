// Consumo de IA: cuánto gasta cada corredora, usuario y clave de la IA de la plataforma.
import { create } from "zustand";
import { iaService } from "@/store/services/ia.service";
import { mensajeDe } from "@/utils/api";
import type { IIaCorredora, IIaGeneral } from "@/store/interfaces/soporte.interface";

interface IIaState {
  general: IIaGeneral | null;
  corredora: IIaCorredora | null;
  onLoading: boolean;
  error: string;
  iaGeneral: (dias?: number) => Promise<void>;
  iaCorredora: (corredoraId: string, dias?: number) => Promise<void>;
}

export const useIaStore = create<IIaState>((set) => {
  const cargar = async (fn: () => Promise<Partial<IIaState>>) => {
    set({ onLoading: true, error: "" });
    try {
      set({ ...(await fn()), onLoading: false });
    } catch (e) {
      set({ onLoading: false, error: mensajeDe(e) });
    }
  };
  return {
    general: null,
    corredora: null,
    onLoading: false,
    error: "",
    iaGeneral: (d) => cargar(async () => ({ general: await iaService.getGeneral(d) })),
    iaCorredora: (c, d) => cargar(async () => ({ corredora: await iaService.getCorredora(c, d) })),
  };
});
