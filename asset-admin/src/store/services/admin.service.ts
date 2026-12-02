// Llamadas HTTP de personas, negocios, propiedades, documentos y plantillas de soporte. Sin manejo de errores: eso lo hace el store.
import { api } from "@/utils/api";
import type {
  IDocumentoFicha,
  IInformePublicacion,
  IIntegraciones,
  ICorredoraNueva,
  IEnvioPlantillas,
  INuevaCorredora,
  INuevaPlantillaPropia,
  IPlantillasWa,
  IWhatsappMeta,
  IEstadoChilepropiedades,
  IPublicacionAuto,
  IResultadoConvecta,
  IPropiedadFicha,
  IPropiedadItem,
  IDocumentosPagina,
  IDatosTipoDocumento,
  IFirmaPlantilla,
  ITipoDocumento,
  INegocioFicha,
  INegocioItem,
  IPagina,
  IPersonaEdicion,
  IPersonaFicha,
  IPersonaItem,
  IPlantillaDetalle,
  IPlantillaItem,
  TRolPersona,
} from "@/store/interfaces/admin.interface";

const datos = <T>(r: { data: T }) => r.data;

export const adminService = {
  // personas
  getPersonas: (corredoraId: string, q: string, eliminadas: boolean, pagina: number) =>
    api.get<IPagina<IPersonaItem>>("/soporte/personas", { params: { corredoraId, q: q.trim() || undefined, eliminadas: eliminadas ? "1" : "0", pagina } }).then(datos),
  getPersona: (corredoraId: string, id: string) => api.get<IPersonaFicha>(`/soporte/personas/${id}`, { params: { corredoraId } }).then(datos),
  crearPersona: (corredoraId: string, b: IPersonaEdicion & { nombre: string }, forzar: boolean) =>
    api.post<IPersonaFicha>("/soporte/personas", { ...b, corredoraId, forzar }).then(datos),
  editarPersona: (corredoraId: string, id: string, b: IPersonaEdicion) => api.patch<IPersonaFicha>(`/soporte/personas/${id}`, { ...b, corredoraId }).then(datos),
  eliminarPersona: (corredoraId: string, id: string, quitarVinculos: boolean) =>
    api.delete(`/soporte/personas/${id}`, { params: { corredoraId, quitarVinculos: quitarVinculos ? "1" : "0" } }).then(datos),
  restaurarPersona: (corredoraId: string, id: string) => api.post<IPersonaFicha>(`/soporte/personas/${id}/restaurar`, { corredoraId }).then(datos),
  fusionarPersonas: (corredoraId: string, origenId: string, destinoId: string) =>
    api.post<IPersonaFicha>("/soporte/personas/fusionar", { corredoraId, origenId, destinoId }).then(datos),
  quitarVinculo: (corredoraId: string, id: string, propiedadId: string, rol: TRolPersona) =>
    api.post<IPersonaFicha>(`/soporte/personas/${id}/quitar-vinculo`, { corredoraId, propiedadId, rol }).then(datos),
  // negocios
  getNegocios: (corredoraId: string, q: string, estado: string, pagina: number) =>
    api.get<IPagina<INegocioItem>>("/soporte/negocios", { params: { corredoraId, q: q.trim() || undefined, estado, pagina } }).then(datos),
  getNegocio: (corredoraId: string, id: string) => api.get<INegocioFicha>(`/soporte/negocios/${encodeURIComponent(id)}`, { params: { corredoraId } }).then(datos),
  // documentos enviados a firmar (sin corredora: todas)
  getDocumentos: (corredoraId: string, q: string, estado: string, pagina: number) =>
    api.get<IDocumentosPagina>("/soporte/documentos", { params: { corredoraId: corredoraId || undefined, q: q.trim() || undefined, estado, pagina } }).then(datos),
  getDocumento: (corredoraId: string, id: string) => api.get<IDocumentoFicha>(`/soporte/documentos/${encodeURIComponent(id)}`, { params: { corredoraId } }).then(datos),
  // propiedades (sin corredora: todas)
  getPropiedades: (corredoraId: string, q: string, operacion: string, archivadas: boolean, pagina: number) =>
    api.get<IPagina<IPropiedadItem>>("/soporte/propiedades", { params: { corredoraId: corredoraId || undefined, q: q.trim() || undefined, operacion, archivadas: archivadas ? "1" : "0", pagina } }).then(datos),
  getPropiedad: (corredoraId: string, id: string) => api.get<IPropiedadFicha>(`/soporte/propiedades/${encodeURIComponent(id)}`, { params: { corredoraId } }).then(datos),
  // integraciones y publicación automática
  getIntegraciones: (corredoraId: string) => api.get<IIntegraciones>("/soporte/integraciones", { params: { corredoraId } }).then(datos),
  // corredoras nuevas y su WhatsApp de Meta propio
  crearCorredora: (b: INuevaCorredora) => api.post<ICorredoraNueva>("/soporte/corredoras", b).then(datos),
  getWhatsappMeta: (corredoraId: string) => api.get<IWhatsappMeta>("/soporte/meta/whatsapp", { params: { corredoraId } }).then(datos),
  enlaceWhatsapp: (corredoraId: string) => api.post<{ url: string; expiraEn: string | null }>("/soporte/meta/whatsapp/enlace", { corredoraId }).then(datos),
  elegirNumero: (corredoraId: string, numeroId: string) => api.put<{ ok: boolean }>("/soporte/meta/whatsapp/numero", { corredoraId, numeroId }).then(datos),
  getPlantillasWa: (corredoraId: string) => api.get<IPlantillasWa>("/soporte/meta/whatsapp/plantillas", { params: { corredoraId } }).then(datos),
  reenviarPlantilla: (corredoraId: string, nombre: string) => api.post<{ nombre: string; estado: string }>("/soporte/meta/whatsapp/plantillas/reenviar", { corredoraId, nombre }, { timeout: 120_000 }).then(datos),
  borrarPlantilla: (corredoraId: string, nombre: string) => api.delete<{ ok: boolean }>("/soporte/meta/whatsapp/plantillas", { params: { corredoraId, nombre } }).then(datos),
  crearPlantillaPropia: (corredoraId: string, b: INuevaPlantillaPropia) => api.post<{ nombre: string; estado: string }>("/soporte/meta/whatsapp/plantillas/propia", { corredoraId, ...b }, { timeout: 120_000 }).then(datos),
  enviarPlantillas: (corredoraId: string, nombres?: string[]) => api.post<IEnvioPlantillas>("/soporte/meta/whatsapp/plantillas", { corredoraId, nombres }, { timeout: 120_000 }).then(datos),
  mensajeria: (corredoraId: string, proveedor: "WECHATIA" | "CANALES") => api.put<{ mensajeria: "WECHATIA" | "CANALES" }>("/soporte/integraciones/mensajeria", { corredoraId, proveedor }).then(datos),
  publicacionAuto: (corredoraId: string, activo: boolean) => api.post<IPublicacionAuto>("/soporte/integraciones/publicacion-auto", { corredoraId, activo }).then(datos),
  detectar: (corredoraId: string) => api.post<IInformePublicacion | null>("/soporte/integraciones/detectar", { corredoraId }, { timeout: 600_000 }).then(datos),
  sincronizarConvecta: (corredoraId: string) => api.post<IResultadoConvecta>("/soporte/integraciones/convecta", { corredoraId }, { timeout: 600_000 }).then(datos),
  cpToken: (corredoraId: string, token: string) => api.put<IEstadoChilepropiedades>("/soporte/integraciones/chilepropiedades", { corredoraId, token }).then(datos),
  cpQuitar: (corredoraId: string) => api.delete<IEstadoChilepropiedades>("/soporte/integraciones/chilepropiedades", { params: { corredoraId } }).then(datos),
  cpRevisar: (corredoraId: string) => api.post<{ nuevos: number; leidos: number }>("/soporte/integraciones/chilepropiedades/revisar", { corredoraId }).then(datos),
  publicarAhora: (corredoraId: string) => api.post<{ encolado: boolean; mensaje: string }>("/soporte/integraciones/publicar", { corredoraId }).then(datos),
  // plantillas
  getPlantillas: (corredoraId: string) => api.get<{ items: IPlantillaItem[] }>("/soporte/plantillas", { params: { corredoraId } }).then(datos),
  getPlantilla: (corredoraId: string, nombre: string) => api.get<IPlantillaDetalle>(`/soporte/plantillas/${nombre}`, { params: { corredoraId } }).then(datos),
  guardarPlantilla: (corredoraId: string, nombre: string, bloques: Record<string, string>, nota: string) =>
    api.put<IPlantillaDetalle>(`/soporte/plantillas/${nombre}`, { corredoraId, bloques, nota: nota || undefined }).then(datos),
  firmaPlantilla: (corredoraId: string, nombre: string, f: IFirmaPlantilla) => api.put<IPlantillaDetalle>(`/soporte/plantillas/${nombre}/firma`, { corredoraId, ...f }).then(datos),
  aprobarPlantilla: (corredoraId: string, nombre: string, revisor: string, nota: string) =>
    api.post<IPlantillaDetalle>(`/soporte/plantillas/${nombre}/aprobar`, { corredoraId, revisor, nota: nota || undefined }).then(datos),
  restaurarPlantilla: (corredoraId: string, nombre: string, version: number) =>
    api.post<IPlantillaDetalle>(`/soporte/plantillas/${nombre}/restaurar`, { corredoraId, version }).then(datos),
  vistaPrevia: (corredoraId: string, nombre: string, bloques?: Record<string, string>) =>
    api.post<{ pdf: string }>(`/soporte/plantillas/${nombre}/vista-previa`, { corredoraId, bloques }).then(datos),
  // tipos de documento (cómo se firma cada uno)
  getTiposDocumento: (corredoraId: string) => api.get<{ items: ITipoDocumento[] }>("/soporte/tipos-documento", { params: { corredoraId } }).then(datos),
  crearTipoDocumento: (corredoraId: string, d: Required<Pick<IDatosTipoDocumento, "nombre" | "tipoFirma" | "tramite">> & Pick<IDatosTipoDocumento, "palabras">) =>
    api.post<ITipoDocumento>("/soporte/tipos-documento", { corredoraId, ...d }).then(datos),
  editarTipoDocumento: (corredoraId: string, id: string, d: IDatosTipoDocumento) => api.put<ITipoDocumento>(`/soporte/tipos-documento/${id}`, { corredoraId, ...d }).then(datos),
  borrarTipoDocumento: (corredoraId: string, id: string) => api.delete(`/soporte/tipos-documento/${id}`, { params: { corredoraId } }).then(datos),
};
