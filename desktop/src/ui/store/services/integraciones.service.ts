// Llamadas al proceso principal para la pantalla Integraciones. Devuelven la respuesta tal cual ({ ok, data, error }):
// el store decide qué mostrar si una falla (las demás integraciones se siguen viendo).
import { apiCruda } from '../../utils/api';
import type { IDriveEstado } from '../interfaces/drive.interface';
import type { IWaEstado } from '../interfaces/whatsapp.interface';
import type { ICanales, IIaEstado, IMetaEstado, IMlEstado } from '../interfaces/integraciones.interface';

/** las conexiones con Google: la cuenta del usuario (calendario y Drive) y el Drive de la empresa */
export interface IGoogleConexion { conectada: boolean; estado: string | null; cuenta: string | null; conectadoEn: string | null; error: string | null }
/** la cuenta de Convecta de la corredora (de donde se importa la cartera) */
export interface IConvectaEstado { disponible: boolean; conectado: boolean; propia: boolean; conectadoEn?: string | null; error?: string | null; admin: boolean }
/** las credenciales de la API de Portalfirma de la corredora (nunca vuelven a la pantalla: solo quién las ingresó) */
export interface IPfApiEstado { conectado: boolean; customerId: string | null; email: string | null; conectadoEn?: string | null; admin: boolean }
/** el token de la cuenta de Chilepropiedades de la corredora (nunca vuelve a la pantalla) */
export interface IChilepropiedadesEstado { conectado: boolean; estado: string | null; conectadoEn: string | null; ultimaSync: string | null; leads: number; error: string | null; admin: boolean }
/** el sitio web de la corredora: llaves de la API pública (la llave completa solo viene al crearla), dominios y qué se publica */
export interface ILlaveWeb { id: string; nombre: string; tipo: 'publica' | 'secreta'; prefijo: string; creada: string }
export interface ISitioWebEstado { publicarTodo: boolean; dominios: string[]; llaves: ILlaveWeb[]; propiedades: number; api: string; documentacion: string; llave?: string }
export interface IGoogleEstado { disponible: boolean; admin: boolean; usuario: IGoogleConexion; empresa: IGoogleConexion }

export const integracionesService = {
  wechatia: () => apiCruda<IWaEstado>('waEstado'),
  conectarWechatia: (token: string, locationId: string) => apiCruda<IWaEstado>('pvClaveWa', { token, locationId }),
  canales: () => apiCruda<ICanales>('waCanales'),
  meta: () => apiCruda<IMetaEstado>('metaEstado'),
  metaIniciar: (tipo: 'FACEBOOK' | 'WHATSAPP') => apiCruda<{ url: string }>('metaIniciar', tipo),
  metaDesconectar: (id: string) => apiCruda('metaDesconectar', id),
  metaTraerLeads: () => apiCruda<{ paginas: number; formularios: number; leads: number; errores: string[] }>('metaTraerLeads'),
  guardarNumeroWa: (numero: string) => apiCruda('waNumero', numero),
  pfApi: () => apiCruda<IPfApiEstado>('pfApiEstado'),
  pfApiConectar: (o: { id: string; customerId: string; email: string; password: string }) => apiCruda<IPfApiEstado>('pfApiConectar', o),
  pfApiDesconectar: () => apiCruda<IPfApiEstado>('pfApiDesconectar'),
  convecta: () => apiCruda<IConvectaEstado>('cvEstado'),
  convectaConectar: (clave: string) => apiCruda<IConvectaEstado>('cvConectar', clave),
  convectaDesconectar: () => apiCruda<IConvectaEstado>('cvDesconectar'),
  sitioWeb: () => apiCruda<ISitioWebEstado>('swEstado'),
  sitioWebAjustar: (o: { publicarTodo?: boolean; dominios?: string[] }) => apiCruda<ISitioWebEstado>('swAjustar', o),
  sitioWebCrearLlave: (o: { nombre: string; tipo: 'publica' | 'secreta' }) => apiCruda<ISitioWebEstado>('swCrearLlave', o),
  sitioWebBorrarLlave: (id: string) => apiCruda<ISitioWebEstado>('swBorrarLlave', id),
  chilepropiedades: () => apiCruda<IChilepropiedadesEstado>('cpEstado'),
  chilepropiedadesConectar: (token: string) => apiCruda<IChilepropiedadesEstado>('cpConectar', token),
  chilepropiedadesDesconectar: () => apiCruda<IChilepropiedadesEstado>('cpDesconectar'),
  ml: () => apiCruda<IMlEstado>('mlEstado'),
  mlConectar: () => apiCruda('mlConectar'),
  mlDesconectar: () => apiCruda('mlDesconectar'),
  kvLlave: (llave: string) => apiCruda<IMlEstado>('kvLlave', llave),
  kvQuitarLlave: () => apiCruda<IMlEstado>('kvQuitarLlave'),
  kvToctoc: (l: { keyCliente: string; keyIntegrador: string; corredorId: string }) => apiCruda<IMlEstado & { mensaje?: string }>('kvToctoc', l),
  kvToctocQuitar: () => apiCruda<IMlEstado>('kvToctocQuitar'),
  google: () => apiCruda<IGoogleEstado>('googleEstado'),
  googleConectar: (proveedor: 'google' | 'google_corredora') => apiCruda<IGoogleEstado>('googleConectar', proveedor),
  googleDesconectar: (proveedor: 'google' | 'google_corredora') => apiCruda<IGoogleEstado>('googleDesconectar', proveedor),
  drive: () => apiCruda<IDriveEstado>('driveStatus'),
  driveConectar: () => apiCruda<{ email?: string }>('driveConnect'),
  driveDesconectar: () => apiCruda('driveDisconnect'),
  maps: () => apiCruda<{ google: boolean }>('dirEstado'),
  ia: () => apiCruda<IIaEstado>('aiStatus'),
};
