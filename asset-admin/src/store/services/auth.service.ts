// Llamadas HTTP de la sesión. Sin manejo de errores: eso lo hace el store.
import { api } from "@/utils/api";
import type { ILoginResponse } from "@/store/interfaces/soporte.interface";

export const authService = {
  ingresar: (email: string, clave: string) =>
    api.post<ILoginResponse>("/auth/ingresar", { email, clave, dispositivo: "asset-admin" }).then((r) => r.data),
  salir: () => api.post("/auth/salir").then(() => undefined),
  /** 403 si la cuenta no es de soporte */
  esSoporte: () => api.get<{ soporte: boolean; email: string }>("/soporte/yo").then((r) => r.data),
};
