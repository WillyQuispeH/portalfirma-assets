// Personas, negocios y plantillas que soporte mira y corrige en cualquier corredora.
import { create } from "zustand";
import { adminService } from "@/store/services/admin.service";
import { mensajeDe } from "@/utils/api";
import type {
  IDocumentoFicha,
  IIntegraciones,
  ICorredoraNueva,
  IEnvioPlantillas,
  INuevaCorredora,
  INuevaPlantillaPropia,
  IPlantillasWa,
  IWhatsappMeta,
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

interface IAdminState {
  personas: IPagina<IPersonaItem>;
  persona: IPersonaFicha | null;
  negocios: IPagina<INegocioItem>;
  negocio: INegocioFicha | null;
  documentos: IDocumentosPagina;
  integraciones: IIntegraciones | null;
  whatsappMeta: IWhatsappMeta | null;
  /** todas las plantillas de WhatsApp de la cuenta de la corredora (pestaña «Plantillas WhatsApp») */
  plantillasWa: IPlantillasWa | null;
  /** el enlace que la corredora abre para conectar su número (se muestra una vez) */
  enlaceWa: { url: string; expiraEn: string | null } | null;
  envioPlantillas: IEnvioPlantillas | null;
  corredoraNueva: ICorredoraNueva | null;
  convecta: IResultadoConvecta | null;
  propiedades: IPagina<IPropiedadItem>;
  propiedad: IPropiedadFicha | null;
  documento: IDocumentoFicha | null;
  plantillas: IPlantillaItem[];
  plantilla: IPlantillaDetalle | null;
  tiposDocumento: ITipoDocumento[];
  onLoading: boolean;
  onSaving: boolean;
  error: string;
  /** lo que salió bien en la última acción */
  aviso: string;
  adminLimpiar: () => void;
  adminPersonas: (c: string, q: string, eliminadas: boolean, pagina: number) => Promise<void>;
  adminPersona: (c: string, id: string) => Promise<void>;
  adminPersonaCrear: (c: string, b: IPersonaEdicion & { nombre: string }, forzar?: boolean) => Promise<string | null>;
  adminPersonaEditar: (c: string, id: string, b: IPersonaEdicion) => Promise<boolean>;
  adminPersonaEliminar: (c: string, id: string, quitarVinculos: boolean) => Promise<boolean>;
  adminPersonaRestaurar: (c: string, id: string) => Promise<void>;
  adminPersonaFusionar: (c: string, origenId: string, destinoId: string) => Promise<void>;
  adminPersonaQuitarVinculo: (c: string, id: string, propiedadId: string, rol: TRolPersona) => Promise<void>;
  adminNegocios: (c: string, q: string, estado: string, pagina: number) => Promise<void>;
  adminNegocio: (c: string, id: string) => Promise<void>;
  adminDocumentos: (c: string, q: string, estado: string, pagina: number) => Promise<void>;
  adminDocumento: (c: string, id: string) => Promise<void>;
  adminPropiedades: (c: string, q: string, operacion: string, archivadas: boolean, pagina: number) => Promise<void>;
  adminPropiedad: (c: string, id: string) => Promise<void>;
  adminIntegraciones: (c: string) => Promise<void>;
  adminWhatsappMeta: (c: string) => Promise<void>;
  adminPlantillasWa: (c: string, silencioso?: boolean) => Promise<void>;
  adminReenviarPlantilla: (c: string, nombre: string) => Promise<void>;
  adminBorrarPlantilla: (c: string, nombre: string) => Promise<void>;
  adminCrearPlantillaPropia: (c: string, b: INuevaPlantillaPropia) => Promise<boolean>;
  adminEnlaceWhatsapp: (c: string) => Promise<void>;
  adminElegirNumero: (c: string, numeroId: string) => Promise<void>;
  adminEnviarPlantillas: (c: string, nombres?: string[]) => Promise<void>;
  adminCrearCorredora: (b: INuevaCorredora) => Promise<boolean>;
  adminLimpiarCorredoraNueva: () => void;
  adminMensajeria: (c: string, proveedor: "WECHATIA" | "CANALES") => Promise<void>;
  adminPublicacionAuto: (c: string, activo: boolean) => Promise<void>;
  adminDetectar: (c: string) => Promise<void>;
  adminPublicarAhora: (c: string) => Promise<void>;
  adminSincronizarConvecta: (c: string) => Promise<void>;
  adminCpToken: (c: string, token: string) => Promise<boolean>;
  adminCpQuitar: (c: string) => Promise<void>;
  adminCpRevisar: (c: string) => Promise<void>;
  adminPlantillas: (c: string) => Promise<void>;
  adminPlantilla: (c: string, nombre: string) => Promise<void>;
  adminPlantillaGuardar: (c: string, nombre: string, bloques: Record<string, string>, nota: string) => Promise<void>;
  adminPlantillaFirma: (c: string, nombre: string, f: IFirmaPlantilla) => Promise<void>;
  adminPlantillaAprobar: (c: string, nombre: string, revisor: string, nota: string) => Promise<boolean>;
  adminPlantillaRestaurar: (c: string, nombre: string, version: number) => Promise<void>;
  adminPlantillaPdf: (c: string, nombre: string, bloques?: Record<string, string>) => Promise<string | null>;
  adminTiposDocumento: (c: string) => Promise<void>;
  adminTipoDocumentoCrear: (c: string, d: { nombre: string; tipoFirma: ITipoDocumento["tipoFirma"]; tramite: ITipoDocumento["tramite"]; palabras?: string[] }) => Promise<boolean>;
  adminTipoDocumentoEditar: (c: string, id: string, d: IDatosTipoDocumento) => Promise<boolean>;
  adminTipoDocumentoBorrar: (c: string, id: string) => Promise<boolean>;
}

const VACIA = { total: 0, porPagina: 100, items: [] };

export const useAdminStore = create<IAdminState>((set) => {
  /** cargando → llamar → guardar, o el error de la API */
  const cargar = async (fn: () => Promise<Partial<IAdminState>>) => {
    set({ onLoading: true, error: "", aviso: "" });
    try {
      set({ ...(await fn()), onLoading: false });
    } catch (e) {
      set({ onLoading: false, error: mensajeDe(e) });
    }
  };
  /** una acción que escribe: devuelve lo que salió, o null si falló (el error queda en el store) */
  const guardar = async <T,>(fn: () => Promise<T>, aviso = ""): Promise<T | null> => {
    set({ onSaving: true, error: "", aviso: "" });
    try {
      const r = await fn();
      set({ onSaving: false, aviso });
      return r;
    } catch (e) {
      set({ onSaving: false, error: mensajeDe(e) });
      return null;
    }
  };
  return {
    personas: VACIA,
    persona: null,
    negocios: VACIA,
    negocio: null,
    documentos: { ...VACIA, conteo: {} },
    documento: null,
    integraciones: null,
    whatsappMeta: null,
    plantillasWa: null,
    enlaceWa: null,
    envioPlantillas: null,
    corredoraNueva: null,
    convecta: null,
    propiedades: VACIA,
    propiedad: null,
    plantillas: [],
    plantilla: null,
    tiposDocumento: [],
    onLoading: false,
    onSaving: false,
    error: "",
    aviso: "",
    adminLimpiar: () => set({ error: "", aviso: "" }),
    adminPersonas: (c, q, e, p) => cargar(async () => ({ personas: await adminService.getPersonas(c, q, e, p) })),
    adminPersona: (c, id) => cargar(async () => ({ persona: await adminService.getPersona(c, id) })),
    adminPersonaCrear: async (c, b, forzar = false) => (await guardar(() => adminService.crearPersona(c, b, forzar)))?.persona.id ?? null,
    adminPersonaEditar: async (c, id, b) => {
      const r = await guardar(() => adminService.editarPersona(c, id, b), "Cambios guardados.");
      if (r) set({ persona: r });
      return !!r;
    },
    adminPersonaEliminar: async (c, id, q) => !!(await guardar(() => adminService.eliminarPersona(c, id, q), "Persona eliminada.")),
    adminPersonaRestaurar: async (c, id) => {
      const r = await guardar(() => adminService.restaurarPersona(c, id), "Persona restaurada.");
      if (r) set({ persona: r });
    },
    adminPersonaFusionar: async (c, o, d) => {
      const r = await guardar(() => adminService.fusionarPersonas(c, o, d), "Personas fusionadas.");
      if (r) set({ persona: r });
    },
    adminPersonaQuitarVinculo: async (c, id, p, rol) => {
      const r = await guardar(() => adminService.quitarVinculo(c, id, p, rol), "Vínculo quitado.");
      if (r) set({ persona: r });
    },
    adminNegocios: (c, q, e, p) => cargar(async () => ({ negocios: await adminService.getNegocios(c, q, e, p) })),
    adminNegocio: (c, id) => cargar(async () => ({ negocio: await adminService.getNegocio(c, id) })),
    adminDocumentos: (c, q, e, p) =>
      cargar(async () => {
        const r = await adminService.getDocumentos(c, q, e, p);
        // si la API todavía no tiene la ruta (o responde otra cosa), la lista queda vacía en vez de romper la pantalla
        return { documentos: Array.isArray(r?.items) ? { ...r, conteo: r.conteo ?? {} } : { ...VACIA, conteo: {} } };
      }),
    adminDocumento: (c, id) => cargar(async () => ({ documento: await adminService.getDocumento(c, id) })),
    adminPropiedades: (c, q, o, a, p) =>
      cargar(async () => {
        const r = await adminService.getPropiedades(c, q, o, a, p);
        return { propiedades: Array.isArray(r?.items) ? r : VACIA };
      }),
    adminPropiedad: (c, id) => cargar(async () => ({ propiedad: await adminService.getPropiedad(c, id) })),
    adminIntegraciones: (c) => cargar(async () => ({ integraciones: await adminService.getIntegraciones(c) })),
    adminWhatsappMeta: (c) => cargar(async () => ({ whatsappMeta: await adminService.getWhatsappMeta(c) })),
    // silencioso: refresco periódico del estado (no tapa la pantalla ni borra los avisos)
    adminPlantillasWa: async (c, silencioso) => {
      if (silencioso) {
        try { set({ plantillasWa: await adminService.getPlantillasWa(c) }); } catch { /* se reintenta en el próximo refresco */ }
        return;
      }
      await cargar(async () => ({ plantillasWa: await adminService.getPlantillasWa(c) }));
    },
    adminReenviarPlantilla: async (c, nombre) => {
      const r = await guardar(() => adminService.reenviarPlantilla(c, nombre));
      if (r) set({ aviso: `Reenviada a revisión como ${r.nombre}.`, plantillasWa: await adminService.getPlantillasWa(c) });
    },
    adminBorrarPlantilla: async (c, nombre) => {
      const r = await guardar(() => adminService.borrarPlantilla(c, nombre), `Plantilla ${nombre} borrada.`);
      if (r) set({ plantillasWa: await adminService.getPlantillasWa(c) });
    },
    adminCrearPlantillaPropia: async (c, b) => {
      const r = await guardar(() => adminService.crearPlantillaPropia(c, b));
      if (r) set({ aviso: `Plantilla ${r.nombre} enviada a revisión de Meta.`, plantillasWa: await adminService.getPlantillasWa(c) });
      return !!r;
    },
    adminEnlaceWhatsapp: async (c) => {
      const r = await guardar(() => adminService.enlaceWhatsapp(c), "Enlace listo: mándaselo a quien administra el negocio de la corredora en Meta.");
      if (r) set({ enlaceWa: r });
    },
    adminElegirNumero: async (c, numeroId) => {
      const r = await guardar(() => adminService.elegirNumero(c, numeroId), "Número elegido: desde ahí enviará Asset.");
      if (r) set({ whatsappMeta: await adminService.getWhatsappMeta(c) });
    },
    adminEnviarPlantillas: async (c, nombres) => {
      set({ envioPlantillas: null });
      const r = await guardar(() => adminService.enviarPlantillas(c, nombres));
      if (r) {
        const ok = r.resultados.filter((x) => x.ok).length;
        set({ envioPlantillas: r, aviso: ok ? `${ok} plantilla${ok === 1 ? "" : "s"} enviada${ok === 1 ? "" : "s"} a revisión de Meta.` : "" });
        set({ whatsappMeta: await adminService.getWhatsappMeta(c), plantillasWa: await adminService.getPlantillasWa(c) });
      }
    },
    adminCrearCorredora: async (b) => {
      set({ corredoraNueva: null });
      const r = await guardar(() => adminService.crearCorredora(b), "Corredora creada.");
      if (r) set({ corredoraNueva: r });
      return !!r;
    },
    adminLimpiarCorredoraNueva: () => set({ corredoraNueva: null }),
    adminMensajeria: async (c, proveedor) => {
      const r = await guardar(() => adminService.mensajeria(c, proveedor), proveedor === "CANALES" ? "Mensajes por Meta propio (asset-channels): el escritorio muestra «Conectar Meta» y deja de leer wechatia." : "Mensajes por wechatia: todo sigue como antes.");
      if (r) set({ integraciones: await adminService.getIntegraciones(c) });
    },
    adminPublicacionAuto: async (c, activo) => {
      const r = await guardar(() => adminService.publicacionAuto(c, activo), activo ? "Publicación automática activada: primero se revisa lo publicado y después se publica lo que falta." : "Publicación automática apagada.");
      if (r) set({ integraciones: await adminService.getIntegraciones(c) });
    },
    adminDetectar: async (c) => {
      const r = await guardar(() => adminService.detectar(c), "Revisión terminada.");
      if (r !== null) set({ integraciones: await adminService.getIntegraciones(c) });
    },
    adminSincronizarConvecta: async (c) => {
      set({ convecta: null });
      const r = await guardar(() => adminService.sincronizarConvecta(c), "Cartera sincronizada con Convecta.");
      if (r) set({ convecta: r, integraciones: await adminService.getIntegraciones(c) });
    },
    adminCpToken: async (c, token) => {
      const r = await guardar(() => adminService.cpToken(c, token), "Token guardado: los contactos se leen cada 5 minutos.");
      if (r) set({ integraciones: await adminService.getIntegraciones(c) });
      return !!r;
    },
    adminCpQuitar: async (c) => {
      const r = await guardar(() => adminService.cpQuitar(c), "Token quitado.");
      if (r) set({ integraciones: await adminService.getIntegraciones(c) });
    },
    adminCpRevisar: async (c) => {
      const r = await guardar(() => adminService.cpRevisar(c));
      if (r) set({ aviso: r.nuevos ? `${r.nuevos} contactos nuevos.` : "No hay contactos nuevos.", integraciones: await adminService.getIntegraciones(c) });
    },
    adminPublicarAhora: async (c) => {
      const r = await guardar(() => adminService.publicarAhora(c));
      if (r) set({ aviso: r.mensaje });
    },
    adminPlantillas: (c) => cargar(async () => ({ plantillas: (await adminService.getPlantillas(c)).items })),
    adminPlantilla: (c, n) => cargar(async () => ({ plantilla: await adminService.getPlantilla(c, n) })),
    adminPlantillaGuardar: async (c, n, b, nota) => {
      const r = await guardar(() => adminService.guardarPlantilla(c, n, b, nota), "Plantilla guardada como versión nueva.");
      if (r) set({ plantilla: r });
    },
    adminPlantillaFirma: async (c, n, f) => {
      const r = await guardar(() => adminService.firmaPlantilla(c, n, f), "Firma actualizada.");
      if (r) set({ plantilla: r });
    },
    adminPlantillaAprobar: async (c, n, rev, nota) => {
      const r = await guardar(() => adminService.aprobarPlantilla(c, n, rev, nota), "Aprobación registrada.");
      if (r) set({ plantilla: r });
      return !!r;
    },
    adminPlantillaRestaurar: async (c, n, v) => {
      const r = await guardar(() => adminService.restaurarPlantilla(c, n, v), v === 0 ? "Volvió a la plantilla base." : `Volvió a la versión ${v}.`);
      if (r) set({ plantilla: r });
    },
    adminPlantillaPdf: async (c, n, b) => (await guardar(() => adminService.vistaPrevia(c, n, b)))?.pdf ?? null,
    adminTiposDocumento: (c) => cargar(async () => ({ tiposDocumento: (await adminService.getTiposDocumento(c)).items })),
    adminTipoDocumentoCrear: async (c, d) => {
      const r = await guardar(() => adminService.crearTipoDocumento(c, d), "Tipo de documento agregado.");
      if (r) set({ tiposDocumento: (await adminService.getTiposDocumento(c)).items });
      return !!r;
    },
    adminTipoDocumentoEditar: async (c, id, d) => {
      const r = await guardar(() => adminService.editarTipoDocumento(c, id, d), "Tipo de documento guardado.");
      if (r) set({ tiposDocumento: (await adminService.getTiposDocumento(c)).items });
      return !!r;
    },
    adminTipoDocumentoBorrar: async (c, id) => {
      const r = await guardar(() => adminService.borrarTipoDocumento(c, id), "Tipo de documento borrado.");
      if (r) set({ tiposDocumento: (await adminService.getTiposDocumento(c)).items });
      return !!r;
    },
  };
});
