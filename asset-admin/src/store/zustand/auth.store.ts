// Sesión de soporte: quién entró y si su cuenta es de soporte.
import { create } from "zustand";
import { authService } from "@/store/services/auth.service";
import { mensajeDe, sesion } from "@/utils/api";
import type { IUsuarioSesion } from "@/store/interfaces/soporte.interface";

interface IAuthState {
  usuario: IUsuarioSesion | null;
  listo: boolean; // ya se revisó si hay sesión guardada
  onLoading: boolean;
  onError: boolean;
  error: string;
  authHidratar: () => Promise<void>;
  authIngresar: (email: string, clave: string) => Promise<boolean>;
  authSalir: () => Promise<void>;
}

export const useAuthStore = create<IAuthState>((set) => ({
  usuario: null,
  listo: false,
  onLoading: false,
  onError: false,
  error: "",

  // al abrir: si hay sesión guardada, comprueba que siga valiendo y que sea de soporte
  authHidratar: async () => {
    if (!sesion.acceso()) return set({ listo: true });
    try {
      const yo = await authService.esSoporte();
      set({ usuario: { id: "", nombre: yo.email, email: yo.email, rol: "SOPORTE" }, listo: true });
    } catch {
      sesion.borrar();
      set({ usuario: null, listo: true });
    }
  },

  authIngresar: async (email, clave) => {
    set({ onLoading: true, onError: false, error: "" });
    try {
      const r = await authService.ingresar(email.trim(), clave);
      sesion.guardar(r.tokenAcceso, r.tokenRenovar);
      try {
        await authService.esSoporte();
      } catch {
        sesion.borrar();
        throw new Error("Esta cuenta no es de soporte de Portalfirma.");
      }
      set({ usuario: r.usuario, onLoading: false, listo: true });
      return true;
    } catch (e) {
      set({ onLoading: false, onError: true, error: mensajeDe(e) });
      return false;
    }
  },

  authSalir: async () => {
    try {
      await authService.salir();
    } catch {
      /* la sesión local se borra igual */
    }
    sesion.borrar();
    set({ usuario: null });
  },
}));
