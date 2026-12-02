// Pantalla Integraciones: el estado de cada servicio conectado a Asset.
// Fuentes: wa:estado y wa:canales (src/main.js, src/wa-servidor.js), ml:estado (src/portales/mercadolibre.js),
// gdrive:status (src/gdrive.js), dir:estado (src/direcciones.js) y ai:status (src/ai.js).
import type { IDriveEstado } from './drive.interface';
import type { IWaEstado } from './whatsapp.interface';

/** un canal de la subcuenta de wechatia */
export interface ICanal {
  id: string; // whatsapp | instagram | facebook | correo | chat
  nombre: string;
  enUso: boolean; // hay conversaciones recientes por este canal
  ultimo: string | null; // fecha del último mensaje por este canal
  conectar: string | null; // la página del panel de wechatia donde se conecta
}

export interface ICanales {
  conectado: boolean;
  local?: boolean; // sin la cuenta de Asset (o en modo de prueba): no se puede saber qué canales se usan
  error: string | null;
  panel: string | null;
  canales: ICanal[];
}

/** una conexión de Meta de la corredora (asset-channels): una cuenta de Facebook o un WhatsApp Business */
export interface IMetaConexion {
  id: string;
  tipo: 'FACEBOOK' | 'WHATSAPP';
  estado: string; // ACTIVA | ERROR | EXPIRADA …
  metaNombre: string | null;
  error: string | null;
  expiraEn: string | null;
  activos: { id: string; tipo: string; nombre: string | null; suscrito: boolean }[];
}
/** Meta propio: solo se muestra cuando la corredora está en «CANALES» (lo define soporte en asset-admin) */
export interface IMetaEstado {
  proveedor: 'WECHATIA' | 'CANALES';
  disponible: boolean; // el servidor tiene las integraciones con Meta activas
  facebook: boolean;
  whatsapp: boolean;
  puedeConectar?: boolean; // solo el administrador
  conexiones: IMetaConexion[];
}

export interface IMlEstado {
  configurada: boolean; // el servidor de Asset tiene la app de Mercado Libre (y hay sesión de Asset)
  conectada: boolean;
  cuenta: { id: string | number | null; nickname: string; email: string } | null;
  via?: 'konver'; // Portal Inmobiliario y TOCTOC por KONVER (src/portales/konver.js)
  error?: string;
  konver?: { conectado: boolean; propia: boolean; cliente: string | null; admin: boolean; error: string | null };
  toctoc?: { conectado: boolean; planActivo: boolean; corredorId: string | null; ambiente: string | null };
}

export interface IIaEstado {
  managed: boolean; // asistente incluido (la clave la pone Portalfirma)
  hasKey: boolean;
  propia: boolean; // clave propia que reemplaza a la incluida
  provider: string;
}

export interface IIntegraciones {
  wechatia: IWaEstado | null;
  canales: ICanales | null;
  meta: IMetaEstado | null;
  ml: IMlEstado | null;
  drive: IDriveEstado | null;
  maps: { google: boolean } | null;
  ia: IIaEstado | null;
}
