// Única instancia de Axios. Pone el token de acceso y, si la API responde 401, renueva la sesión una vez con el token de
// renovación (los dos viven en localStorage); si no se puede, cierra la sesión y manda a /login.
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { config } from "@/utils/config";

const ACCESO = "asset-admin:acceso";
const RENOVAR = "asset-admin:renovar";
const enNavegador = () => typeof window !== "undefined";

export const sesion = {
  acceso: () => (enNavegador() ? localStorage.getItem(ACCESO) : null),
  guardar: (acceso: string, renovar: string) => {
    localStorage.setItem(ACCESO, acceso);
    localStorage.setItem(RENOVAR, renovar);
  },
  borrar: () => {
    localStorage.removeItem(ACCESO);
    localStorage.removeItem(RENOVAR);
  },
};

export const api = axios.create({ baseURL: config.apiUrl, headers: { "Content-Type": "application/json" } });

api.interceptors.request.use((c) => {
  const t = sesion.acceso();
  if (t) c.headers.Authorization = `Bearer ${t}`;
  return c;
});

let renovando: Promise<string | null> | null = null;
async function renovar(): Promise<string | null> {
  const tokenRenovar = enNavegador() ? localStorage.getItem(RENOVAR) : null;
  if (!tokenRenovar) return null;
  try {
    const r = await axios.post(`${config.apiUrl}/auth/renovar`, { tokenRenovar });
    sesion.guardar(r.data.tokenAcceso, r.data.tokenRenovar ?? tokenRenovar);
    return r.data.tokenAcceso as string;
  } catch {
    return null;
  }
}

api.interceptors.response.use(
  (r) => r,
  async (e: AxiosError) => {
    const original = e.config as (InternalAxiosRequestConfig & { _reintento?: boolean }) | undefined;
    if (e.response?.status === 401 && original && !original._reintento && !original.url?.includes("/auth/")) {
      original._reintento = true;
      renovando ??= renovar().finally(() => (renovando = null));
      const nuevo = await renovando;
      if (nuevo) {
        original.headers.Authorization = `Bearer ${nuevo}`;
        return api(original);
      }
      sesion.borrar();
      if (enNavegador() && location.pathname !== "/login") location.href = "/login";
    }
    return Promise.reject(e);
  },
);

/** el mensaje de error que mandó la API (o uno genérico) */
export function mensajeDe(e: unknown): string {
  const d = (e as AxiosError<{ message?: string | string[] }>)?.response?.data;
  const m = Array.isArray(d?.message) ? d.message.join(" · ") : d?.message;
  return m || (e as Error)?.message || "No se pudo completar.";
}
