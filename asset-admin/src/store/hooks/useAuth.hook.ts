// Interfaz pública de la sesión para los componentes (no importan el store directo).
import { useAuthStore } from "@/store/zustand/auth.store";

export function useAuth() {
  const usuario = useAuthStore((s) => s.usuario);
  const listo = useAuthStore((s) => s.listo);
  const onLoading = useAuthStore((s) => s.onLoading);
  const onError = useAuthStore((s) => s.onError);
  const error = useAuthStore((s) => s.error);
  const authHidratar = useAuthStore((s) => s.authHidratar);
  const authIngresar = useAuthStore((s) => s.authIngresar);
  const authSalir = useAuthStore((s) => s.authSalir);
  return { usuario, listo, onLoading, onError, error, authHidratar, authIngresar, authSalir };
}
