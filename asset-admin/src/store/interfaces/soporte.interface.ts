// Lo que entrega /v1/soporte de la API de Asset (api/src/soporte/soporte.ts). La API es la fuente de verdad: si cambia, se copia aquí.
export interface IUsuarioSesion {
  id: string;
  nombre: string;
  email: string;
  rol: string;
}
export interface ILoginResponse {
  tokenAcceso: string;
  tokenRenovar: string;
  usuario: IUsuarioSesion;
}

export interface ICorredora {
  id: string;
  nombre: string;
  rut: string | null;
  /** quién maneja sus mensajes: wechatia o Meta propio (asset-channels) */
  mensajeria: "WECHATIA" | "CANALES";
  usuarios: number;
  activos: number;
  ultimoIngreso: string | null;
  conversaciones7d: number;
}

export interface IWhatsAppUsuario {
  telefono: string | null;
  activo: boolean;
  vinculadoEn: string | null;
  senalEn: string | null;
}
export interface IUsuario {
  id: string;
  nombre: string;
  email: string;
  rol: string;
  telefono: string;
  activo: boolean;
  ultimoIngreso: string | null;
  whatsapp: IWhatsAppUsuario | null;
  conversaciones: number;
  ultimaConversacion: string | null;
  acciones: number;
  ultimaAccion: string | null;
}

export interface IConversacionResumen {
  id: string;
  titulo: string;
  canal: "app" | "whatsapp";
  mensajes: number;
  resumen: string;
  ultimo: string;
  creado: string;
  actualizado: string;
}

/** una línea de la conversación con el Agente (k = tipo: user, bot, tool, nota, error, confirm, hecho, sig, sug2…) */
export interface IItemConversacion {
  k: string;
  text?: string;
  name?: string;
  estado?: string;
  resumen?: string;
  hecho?: string;
  titulo?: string;
  args?: Record<string, unknown>;
  [otro: string]: unknown;
}
export interface IConversacion {
  id: string;
  titulo: string;
  creado: string;
  actualizado: string;
  resumen: string;
  ctx: unknown;
  items: IItemConversacion[];
}

export interface IHiloWhatsApp {
  asistente: string;
  mensajes: { role: "user" | "assistant"; content: string }[];
}
export interface IHilosResponse {
  telefono: string | null;
  /** lo que escribió y nadie le respondió (el servidor no pudo y su Asset no contestó) */
  sinResponder: { t: string; texto: string }[];
  hilos: IHiloWhatsApp[];
}

export interface IAccion {
  t: string;
  canal: "app" | "whatsapp";
  herramienta: string;
  accion: string | null;
  ok: boolean;
  resumen: string;
}

// ---- Incidencias (api/src/soporte/incidencias.ts)
export type TEstadoInc = "nueva" | "en_curso" | "resuelta";
export type TPrioridadInc = "baja" | "media" | "alta" | "urgente";
export type TModuloInc = "conversacion" | "persona" | "negocio" | "propiedad" | "plantilla" | "documento" | "whatsapp" | "agente" | "usuario" | "otro";

export interface IIncidencia {
  id: number;
  titulo: string;
  descripcion: string;
  modulo: TModuloInc;
  estado: TEstadoInc;
  prioridad: TPrioridadInc;
  origen: "manual" | "automatica";
  corredoraId: string | null;
  corredora: string;
  usuarioId: string | null;
  usuario: string;
  enlace: string;
  responsable: string | null;
  creadaPor: string;
  creada: string;
  actualizada: string;
  resuelta: string | null;
}
export interface IIncidenciaNota {
  id: number;
  autor: string;
  texto: string;
  sistema: boolean;
  creada: string;
}
export interface IIncidenciaDetalle extends IIncidencia {
  notas: IIncidenciaNota[];
}
export interface IIncidenciasResponse {
  items: IIncidencia[];
  conteo: Record<TEstadoInc, number>;
}
export interface IIncidenciasFiltro {
  estado: "abiertas" | "todas" | TEstadoInc;
  modulo?: TModuloInc | "";
  responsable?: "yo" | "";
  q?: string;
}
export interface IIncidenciaNueva {
  titulo: string;
  descripcion: string;
  modulo: TModuloInc;
  prioridad: TPrioridadInc;
  corredoraId?: string;
  usuarioId?: string;
  enlace?: string;
  responsable?: string;
}
export type IIncidenciaCambio = Partial<{
  estado: TEstadoInc;
  prioridad: TPrioridadInc;
  modulo: TModuloInc;
  titulo: string;
  descripcion: string;
  responsable: string | null;
}>;

// ---- WhatsApp de soporte (api/src/soporte/soporte-wa.ts)
export interface IWaResumen {
  vinculos: { total: number; activos: number; pendientes: number };
  entrantesSinTomar: number;
  programados7d: { enviados: number; fallidos: number; noEntregados: number; pendientes: number };
  hilos7d: number;
  pausados: number;
  problemas: {
    enviosFallidos: { id: string; cuando: string; estado: string; usuario: string; telefono: string; nombre: string; texto: string; motivo: string }[];
    mensajesSinTomar: { id: number; desde: string; usuario: string; texto: string }[];
    vinculosPendientes: { usuarioId: string; usuario: string; telefono: string | null }[];
  };
}
/** una acción del asistente que falló por un error del servidor (se reintenta desde aquí) */
export interface IWaFallo {
  id: string;
  usuarioId: string;
  usuario: string;
  asistente: string;
  herramienta: string;
  error: string;
  /** lo último que escribió el corredor (por ejemplo «sí») */
  mensaje: string;
  estado: "pendiente" | "reintentando" | "resuelto" | "fallido_de_nuevo" | "descartado";
  intentos: number;
  creadoEn: string;
  reintentadoEn: string | null;
  reintentadoPor: string | null;
}
export interface IWaCliente {
  telefono: string;
  nombre: string;
  tipo: "lead" | "persona" | "desconocido";
  asistente: string;
  roles: string[];
  corredor: string;
  mensajes: number;
  ultimo: { de: "cliente" | "asistente"; texto: string } | null;
  ultimaRespuesta: string | null;
  actualizado: string;
  pausaHasta: string | null;
}
export interface IWaClienteDetalle {
  telefono: string;
  nombre: string;
  tipo: "lead" | "persona" | "desconocido";
  asistente: string;
  roles: string[];
  corredor: string;
  leadId: string | null;
  personaId: string | null;
  pausaHasta: string | null;
  ultimaRespuesta: string | null;
  hilo: { role: string; content: string }[];
  conversacion: { fecha: string; de: string; autor: string; texto: string; tipo: string }[];
  envios: { cuando: string; estado: string; texto: string }[];
}

// ---- Consumo de IA (solo registro: no limita nada)
export interface IIaCifras {
  llamadas: number;
  entrada: number;
  salida: number;
  cacheLectura: number;
  cacheEscritura: number;
  tokens: number;
}
export interface IIaGeneral {
  dias: number | null;
  total: IIaCifras;
  corredoras: (IIaCifras & { corredoraId: string; nombre: string; usuarios: number })[];
  claves: (IIaCifras & { clave: string | null })[];
  porDia: (IIaCifras & { dia: string })[];
  transcripcion: IIaTranscripcion;
}
/** transcripción de audios (AssemblyAI / OpenAI): en segundos de audio y costo estimado en USD, aparte de los tokens */
export interface IIaAudio {
  llamadas: number;
  segundos: number;
  tokens: number;
  costoUsd: number;
}
export interface IIaTranscripcion {
  total: IIaAudio;
  modelos: (IIaAudio & { modelo: string; clave: string | null })[];
  usos: (IIaAudio & { uso: string })[];
  corredoras: (IIaAudio & { corredoraId: string; nombre: string })[];
  porDia: (IIaAudio & { dia: string })[];
  ultimas: { id: string; fecha: string; corredora: string; usuario: string | null; uso: string; modelo: string; clave: string | null; segundos: number | null; tokens: number | null; costoUsd: number }[];
}
export interface IIaCorredora {
  dias: number | null;
  corredora: { id: string; nombre: string };
  /** usuarioId null = lo que hace el sistema por la corredora (asistentes con clientes, análisis, postventa…) */
  usuarios: (IIaCifras & { usuarioId: string | null; nombre: string | null; email: string | null; activo: boolean | null })[];
  usos: (IIaCifras & { uso: string })[];
  modelos: (IIaCifras & { modelo: string })[];
  claves: (IIaCifras & { clave: string | null })[];
  porDia: (IIaCifras & { dia: string })[];
  transcripcion: IIaTranscripcion;
}

/** las integraciones de un usuario (GET /soporte/usuario-integraciones) */
export interface IIntegracionesUsuario {
  usuario: { id: string; nombre: string; telefono: string };
  portalfirma: {
    corredoraConectada: boolean;
    /** su usuario (UUID) en la cuenta de Portalfirma: va como userId en sendToSign y getAll */
    userId: string | null;
    /** credenciales propias (si no, usa las de la corredora) */
    propias: { customerId: string; email: string; conectadoEn: string | null } | null;
  };
  whatsapp: { telefono: string | null; activo: boolean; vinculadoEn: string | null; codigoPendiente: string | null } | null;
  conexiones: { proveedor: string; nombre: string; estado: string; cuenta: string | null; conectadoEn: string; error: string | null }[];
}
export interface ICredencialesPortalfirma { id: string; customerId: string; email: string; password: string }
