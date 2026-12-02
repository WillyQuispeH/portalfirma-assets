// Lo que entregan /v1/soporte/personas, /negocios y /plantillas de la API de Asset (api/src/soporte/soporte-*.ts).
export type TRolPersona = "propietario" | "arrendatario" | "comprador" | "codeudor" | "interesado" | "proveedor";

export interface IPersonaItem {
  id: string;
  nombre: string;
  rut: string;
  tipo: "natural" | "juridica";
  email: string;
  telefono: string;
  roles: TRolPersona[];
  eliminada: boolean;
  actualizada: string;
}
export interface IPagina<T> {
  total: number;
  porPagina: number;
  items: T[];
}
export interface IPersonaDatos {
  id: string;
  nombre: string;
  rut: string;
  tipo: "natural" | "juridica";
  email: string;
  telefono: string;
  direccion: string;
  estadoCivil: string;
  profesion: string;
  nacionalidad: string;
  roles: TRolPersona[];
  notas: string;
}
export interface IPersonaFicha {
  persona: IPersonaDatos;
  eliminada: boolean;
  vinculos: { propiedadId: string; rol: TRolPersona; codigo: string; titulo: string; direccion: string; eliminada: boolean }[];
  negocios: { id: string; codigo: string; tipo: string; estado: string; etapa: string }[];
  leads: { id: string; nombre: string; estado: string; origen: string }[];
  historial: { fecha: string; texto: string; tipo: string | null }[];
  parecidas: { id: string; nombre: string; rut: string; email: string; telefono: string; motivo: string }[];
}
export type IPersonaEdicion = Partial<Omit<IPersonaDatos, "id">>;

export interface INegocioItem {
  id: string;
  codigo: string;
  tipo: string;
  estado: string;
  etapa: string;
  cliente: string;
  propiedad: string;
  corredor: string;
  proximaFecha: string | null;
  actualizado: string;
}
export interface INegocioFicha {
  id: string;
  codigo: string;
  tipo: string;
  estado: string;
  etapa: string;
  proximaFecha: string | null;
  creado: string;
  actualizado: string;
  eliminado: boolean;
  cliente: { id: string; nombre: string; rut: string } | null;
  propiedad: { id: string; codigo: string; titulo: string; direccion: string } | null;
  corredor: { id: string; nombre: string; email: string } | null;
  firmas: { id: string; operacion: number | null; documento: string; estado: string; legalizado: boolean; firmados: number; total: number; enviado: string; firmantes: unknown }[];
  historial: { fecha: string; texto: string; tipo: string | null }[];
  datos: unknown;
}

export type TTipoFirma = "simple" | "avanzada" | "visada" | "enrolada";
export interface IFirmaPlantilla {
  tipoFirma: TTipoFirma;
  tramite: "none" | "legalization";
}
export type TEstadoPlantilla = "aprobada" | "borrador" | "revisar";
export interface IAprobacionPlantilla {
  revisor: string;
  nota: string;
  porNombre: string;
  en: string;
  n: number;
}
export interface IPlantillaItem {
  nombre: string;
  titulo: string;
  descripcion: string;
  estado: TEstadoPlantilla;
  version: number;
  propia: boolean;
  cambiadas: number;
  editables: number;
  aprobacion: IAprobacionPlantilla | null;
  firma: IFirmaPlantilla;
  actualizada: string | null;
}
export interface IPlantillaDetalle {
  titulo: string;
  descripcion: string;
  estado: TEstadoPlantilla;
  version: number;
  aprobacion: IAprobacionPlantilla | null;
  firma: IFirmaPlantilla;
  variables: string[];
  bloques: { clave: string; titulo: string; tipo: string; editable: boolean; base: string | null; texto: string | null; cambiado: boolean }[];
  versiones: { n: number; nota: string; porNombre: string; en: string; cambiadas: number }[];
}

// ---- Tipos de documento (api/src/soporte/soporte-tipos-documento.ts): cómo se firma cada documento de la corredora
export interface ITipoDocumento {
  id: string;
  nombre: string;
  tipoFirma: TTipoFirma;
  tramite: "none" | "legalization";
  /** otras formas de nombrarlo, para reconocerlo en un documento */
  palabras: string[];
  /** la plantilla de Asset de la que viene la firma (null = la firma es de este tipo) */
  plantilla: string | null;
}
export interface IDatosTipoDocumento {
  nombre?: string;
  tipoFirma?: TTipoFirma;
  tramite?: "none" | "legalization";
  palabras?: string[];
}

// ---- Documentos enviados a firmar (api/src/soporte/soporte-documentos.ts)
export type TEstadoDocumento = "en_firma" | "firmado" | "anulado" | "rechazado" | "pendiente_pago";
export interface IFirmanteDocumento {
  nombre: string;
  rut: string;
  rol: string;
  email: string;
  telefono: string;
  personaId: string | null;
  firmo: boolean;
}
export interface IDocumentoItem {
  id: string;
  corredoraId: string;
  corredora: string;
  operacion: number | null;
  documento: string;
  origen: string;
  estado: TEstadoDocumento | string;
  legalizado: boolean;
  firmados: number;
  total: number;
  firmantes: IFirmanteDocumento[];
  negocioId: string | null;
  negocio: string;
  enviadoPor: string;
  enviado: string;
  firmado: string | null;
  revisado: string | null;
  actualizado: string;
}
export interface IDocumentosPagina extends IPagina<IDocumentoItem> {
  conteo: Record<string, number>;
}
export interface IDocumentoFicha extends Omit<IDocumentoItem, "enviadoPor"> {
  propiedades: { id: string; codigo: string; titulo: string; direccion: string }[];
  enviadoPor: { id: string; nombre: string; email: string } | null;
  creado: string;
  eliminado: boolean;
  datos: unknown;
}

// ---- Propiedades (api/src/soporte/soporte-propiedades.ts)
export interface IPropiedadItem {
  id: string;
  corredoraId: string;
  corredora: string;
  codigo: string;
  titulo: string;
  tipo: string;
  venta: boolean;
  arriendo: boolean;
  precioVenta: number | null;
  monedaVenta: string | null;
  precioArriendo: number | null;
  monedaArriendo: string | null;
  estadoVenta: string | null;
  estadoArriendo: string | null;
  direccion: string;
  captador: string;
  foto: string | null;
  fotos: number;
  negocios: number;
  personas: number;
  archivada: boolean;
  origen: string;
  actualizado: string;
}
export interface IPropiedadFicha extends Omit<IPropiedadItem, "captador" | "foto" | "fotos" | "negocios" | "personas"> {
  region: string;
  rol: string;
  caracteristicas: {
    supTotal: number | null;
    supUtil: number | null;
    dormitorios: number | null;
    banos: number | null;
    estacionamientos: number | null;
    bodegas: number | null;
    amoblado: boolean;
    gastosComunes: number | null;
  };
  descripcion: string;
  notasInternas: string;
  etiquetas: string[];
  captador: { id: string; nombre: string; email: string } | null;
  eliminada: boolean;
  creado: string;
  fotos: { id: string; url: string; destacada: boolean }[];
  archivos: { id: string; nombre: string; tipo: string; creado: string }[];
  personas: { id: string; nombre: string; rut: string; email: string; telefono: string; rol: string }[];
  negocios: { id: string; codigo: string; tipo: string; estado: string; etapa: string; actualizado: string }[];
  firmas: { id: string; documento: string; operacion: number | null; estado: string; firmados: number; total: number; enviado: string }[];
  portales: unknown;
  ficha: unknown;
}

// ---- Integraciones y publicación automática (api/src/soporte/soporte-integraciones.ts, api/src/conexiones/publicacion-auto.ts)
export interface IInformePublicacion {
  inicio: string;
  fin?: string;
  motivo: string;
  portales: Record<string, { conectado: boolean; detectados?: number; vinculados?: number; error?: string | null; publicados: number; fallidos: number; cupoAgotado?: boolean }>;
  publicados: { codigo: string; propiedadId: string; portal: string; op: string; aviso?: string | null }[];
  pendientes: { codigo: string; propiedadId: string; portal: string; op: string; faltan: string[] }[];
  sinPropiedad: { portal: string; id: string; titulo: string; referencia: string; url: string | null }[];
  error?: string | null;
}
export interface IPublicacionAuto {
  activo: boolean;
  actualizado: string | null;
  ultimo: IInformePublicacion | null;
  ultimaDeteccion: IInformePublicacion | null;
}
/** una plantilla de WhatsApp de Asset y cómo va en la cuenta de Meta de la corredora */
export interface IPlantillaMeta {
  nombre: string;
  titulo: string;
  uso: string;
  categoria: string;
  cuerpo: string;
  variables: string[];
  botones: string[];
  /** SIN_ENVIAR | PENDING | APPROVED | REJECTED | PAUSED | DISABLED … (lo que diga Meta) */
  estado: string;
  motivo: string | null;
  /** cómo se llama en Meta la versión vigente (p. ej. asset_x_v2); null si aún no se envió */
  nombreMeta: string | null;
}
/** una plantilla de la cuenta de WhatsApp de la corredora, con su texto */
export interface IPlantillaCuenta {
  nombre: string;
  estado: string;
  idioma: string;
  categoria: string;
  cuerpo: string;
  botones: string[];
  motivo: string | null;
}
export interface INumeroWhatsapp {
  id: string;
  numero: string | null;
  nombre: string | null;
  principal: boolean;
  calidad: string | null;
  coexistencia: boolean;
  errorRegistro: string | null;
}
export interface IWhatsappMeta {
  nombre: string;
  mensajeria: "WECHATIA" | "CANALES";
  /** el servidor tiene las integraciones con Meta activas */
  disponible: boolean;
  conectado: boolean;
  waba: { id: string; nombre: string | null } | null;
  numeros: INumeroWhatsapp[];
  plantillas: IPlantillaMeta[];
  /** plantillas de la cuenta que no son de Asset */
  otras: { nombre: string; estado: string }[];
  error: string | null;
}
export interface IPlantillasWa extends IWhatsappMeta {
  /** las de la corredora que no son de Asset */
  propias: IPlantillaCuenta[];
  /** las versiones de cada plantilla de Asset (la más nueva primero) */
  versiones: Record<string, IPlantillaCuenta[]>;
}
export interface INuevaPlantillaPropia {
  nombre: string;
  categoria: "UTILITY" | "MARKETING";
  cuerpo: string;
  ejemplos: string[];
  botones: string[];
}
export interface IEnvioPlantillas {
  resultados: { nombre: string; ok: boolean; estado?: string; error?: string }[];
}
export interface ICorredoraNueva {
  id: string;
  nombre: string;
  rut: string | null;
  mensajeria: "WECHATIA" | "CANALES";
  admin: { nombre: string; email: string; claveTemporal: string };
}
export interface INuevaCorredora {
  nombre: string;
  rut?: string;
  mensajeria: "WECHATIA" | "CANALES";
  admin: { nombre: string; email: string; clave?: string };
}

export interface IIntegraciones {
  /** quién maneja los mensajes de la corredora: wechatia (lo de hoy) o asset-channels (Meta propio) */
  mensajeria: "WECHATIA" | "CANALES";
  propiedades: number;
  resumen: { id: string; nombre: string; conectado: boolean; detalle: string }[];
  konver: { ok: boolean; error?: string; cliente?: string | null; cupo?: number | null; pi?: { conectado: boolean; nickname: string | null; tipoUsuario: string | null; tipos: { id: string; nombre: string; restantes: number | null }[] }; toctoc?: { conectado: boolean; planActivo: boolean; ambiente: string | null } } | null;
  portales: { id: string; nombre: string; via: string; conectado: boolean; pausado: boolean; publicados: number; pausados: number; vinculados: number; conError: number }[];
  conexiones: { id: string; proveedor: string; nombre: string; de: string; estado: string; cuenta: string | null; conectadoEn: string; expiraEn: string | null; error: string | null }[];
  contacto: { whatsapp: string | null; email: string | null; tipoAviso: string };
  publicacionAuto: IPublicacionAuto;
  chilepropiedades: IEstadoChilepropiedades;
}
export interface IResultadoConvecta {
  total: number;
  nuevas: number;
  actualizadas: number;
  sinCambios: number;
  personas: number;
  captadores: number;
  sinCaptador: number;
  sinCorredor: { email: string; nombre: string; propiedades: number }[];
}
export interface IEstadoChilepropiedades {
  conectado: boolean;
  estado: string | null;
  conectadoEn: string | null;
  ultimaSync: string | null;
  ultimoMensaje: number | null;
  leads: number;
  error: string | null;
}
