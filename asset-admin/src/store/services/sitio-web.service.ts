// El sitio web de una corredora (llaves de la API pública, dominios y «publicar todo»), desde soporte.
import { api } from "@/utils/api";

export interface ILlaveWeb { id: string; nombre: string; tipo: "publica" | "secreta"; prefijo: string; creada: string }
export interface ISitioWeb { publicarTodo: boolean; dominios: string[]; llaves: ILlaveWeb[]; propiedades: number; api: string; documentacion: string; llave?: string }

const datos = <T,>(r: { data: T }) => r.data;
export const sitioWebService = {
  ver: (corredoraId: string) => api.get<ISitioWeb>("/soporte/sitio-web", { params: { corredoraId } }).then(datos),
  ajustar: (corredoraId: string, o: { publicarTodo?: boolean; dominios?: string[] }) => api.put<ISitioWeb>("/soporte/sitio-web", { corredoraId, ...o }).then(datos),
  crear: (corredoraId: string, nombre: string, tipo: "publica" | "secreta") => api.post<ISitioWeb>("/soporte/sitio-web/llaves", { corredoraId, nombre, tipo }).then(datos),
  revocar: (corredoraId: string, id: string) => api.delete<ISitioWeb>(`/soporte/sitio-web/llaves/${encodeURIComponent(id)}`, { params: { corredoraId } }).then(datos),
};
