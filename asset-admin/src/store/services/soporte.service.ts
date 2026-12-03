// Llamadas HTTP de soporte (solo lectura). Sin manejo de errores: eso lo hace el store.
import { api } from "@/utils/api";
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
  // integraciones de un usuario
  getIntegracionesUsuario: (usuarioId: string) =>
    api.get<IIntegracionesUsuario>("/soporte/usuario-integraciones", { params: { usuarioId } }).then((r) => r.data),
  pfUsuario: (usuarioId: string, userId: string | null) =>
    api.put<IIntegracionesUsuario>("/soporte/usuario-integraciones/portalfirma", { usuarioId, userId }).then((r) => r.data),
  pfCredenciales: (usuarioId: string, c: ICredencialesPortalfirma) =>
    api.put<IIntegracionesUsuario>("/soporte/usuario-integraciones/portalfirma/credenciales", { usuarioId, ...c }).then((r) => r.data),
  pfQuitarCredenciales: (usuarioId: string) =>
    api.delete<IIntegracionesUsuario>("/soporte/usuario-integraciones/portalfirma/credenciales", { params: { usuarioId } }).then((r) => r.data),
  waVincular: (usuarioId: string, telefono: string) =>
    api.put<IIntegracionesUsuario>("/soporte/usuario-integraciones/whatsapp", { usuarioId, telefono }).then((r) => r.data),
  waDesvincular: (usuarioId: string) =>
    api.delete<IIntegracionesUsuario>("/soporte/usuario-integraciones/whatsapp", { params: { usuarioId } }).then((r) => r.data),
  quitarConexion: (usuarioId: string, proveedor: string) =>
    api.delete<IIntegracionesUsuario>("/soporte/usuario-integraciones/conexion", { params: { usuarioId, proveedor } }).then((r) => r.data),
};
