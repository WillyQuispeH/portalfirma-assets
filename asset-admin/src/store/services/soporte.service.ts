// Llamadas HTTP de soporte (solo lectura). Sin manejo de errores: eso lo hace el store.
import { api } from "@/utils/api";
import type {
  IAccion,
  IConversacion,
  IConversacionResumen,
  ICorredora,
  IHilosResponse,
  IUsuario,
} from "@/store/interfaces/soporte.interface";

export interface IClaveNueva { usuarioId: string; email: string; claveTemporal: string }

export const soporteService = {
  cambiarClave: (usuarioId: string, clave?: string) =>
    api.put<IClaveNueva>("/soporte/usuarios/clave", { usuarioId, clave }).then((r) => r.data),
  getCorredoras: () => api.get<ICorredora[]>("/soporte/corredoras").then((r) => r.data),
  getUsuarios: (corredoraId: string) =>
    api.get<IUsuario[]>("/soporte/usuarios", { params: { corredoraId } }).then((r) => r.data),
  getConversaciones: (usuarioId: string) =>
    api.get<IConversacionResumen[]>("/soporte/conversaciones", { params: { usuarioId } }).then((r) => r.data),
  getConversacion: (usuarioId: string, id: string) =>
    api.get<IConversacion>(`/soporte/conversaciones/${encodeURIComponent(id)}`, { params: { usuarioId } }).then((r) => r.data),
  getHilos: (usuarioId: string) =>
    api.get<IHilosResponse>("/soporte/hilos", { params: { usuarioId } }).then((r) => r.data),
  getRegistro: (usuarioId: string, limite = 200) =>
    api.get<IAccion[]>("/soporte/registro", { params: { usuarioId, limite } }).then((r) => r.data),
};
