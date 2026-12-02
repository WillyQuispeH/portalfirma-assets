// Llamadas HTTP del consumo de IA. Sin manejo de errores: eso lo hace el store.
import { api } from "@/utils/api";
import type { IIaCorredora, IIaGeneral } from "@/store/interfaces/soporte.interface";

export const iaService = {
  getGeneral: (dias?: number) => api.get<IIaGeneral>("/soporte/ia/consumo", { params: { dias } }).then((r) => r.data),
  getCorredora: (corredoraId: string, dias?: number) =>
    api.get<IIaCorredora>(`/soporte/ia/consumo/${corredoraId}`, { params: { dias } }).then((r) => r.data),
};
