// Aviso por WhatsApp a los administradores cuando un corredor pide una acción en Portal Inmobiliario (conexiones/aprobaciones-pi.ts).
//  · Va al celular vinculado de cada administrador, como texto libre, si escribió al número de la empresa en las últimas 24 h.
//  · Fuera de esa ventana va con la plantilla «asset_aprobacion_portal» (Meta + flujo «etiqueta añadida» de wechatia, como el
//    aviso de firma). Si no se puede, el aviso queda igual en su app (aprobaciones-pi ya lo crea en la tabla avisos).
// Nunca lanza error: un fallo de WhatsApp no debe frenar la solicitud.
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WechatiaError, WechatiaService } from './wechatia';
import { EnviadosService } from './enviados';

export const ETIQUETA_APROBACION_PORTAL = 'asset_aprobacion_portal';

export interface SolicitudAvisada {
  corredoraId: string;
  usuarioId: string;
  /** «Ana Pérez pide publicar PF-7001 (venta)» */
  solicitud: string;
}

/** el texto libre (dentro de 24 h) */
export function textoAvisoAprobacion(nombre: string, solicitud: string): string {
  return `Hola${nombre ? ' ' + nombre : ''}, ${solicitud} en Portal Inmobiliario.\n\nApruébalo o recházalo en Asset, en la ficha de la propiedad.`;
}

/** los campos de la plantilla (una sola línea cada uno: Meta no acepta saltos de línea en las variables) */
export function camposAvisoAprobacion(nombre: string, solicitud: string) {
  return {
    nombre: nombre.split(/\s+/)[0] || 'administrador',
    solicitud: solicitud.replace(/\s+/g, ' ').trim().slice(0, 300),
  };
}

@Injectable()
export class AvisoAprobacionService {
  private readonly log = new Logger('AvisoAprobacion');

  constructor(
    private readonly db: PrismaService,
    private readonly wa: WechatiaService,
    private readonly enviados: EnviadosService,
  ) {}

  /** 'texto' (WhatsApp dentro de 24 h), 'plantilla' (fuera de 24 h) o 'app' (no se pudo: queda solo en la app) */
  async avisar(s: SolicitudAvisada): Promise<'texto' | 'plantilla' | 'app'> {
    let datos: { telefono: string; nombre: string } | null = null;
    try {
      const v = await this.db.waVinculo.findUnique({ where: { usuarioId: s.usuarioId } });
      if (!v?.activo || !v.telefono) return 'app';
      const cli = await this.wa.cliente(s.corredoraId);
      if (!cli) return 'app';
      const u = await this.db.usuario.findUnique({ where: { id: s.usuarioId }, select: { nombre: true } });
      datos = { telefono: v.telefono, nombre: u?.nombre ?? '' };
      const texto = textoAvisoAprobacion(datos.nombre.split(/\s+/)[0] || '', s.solicitud);
      const r = await cli.enviar({ telefono: v.telefono, nombre: datos.nombre, texto, revisiones: 2 });
      await this.enviados.registrar(s.corredoraId, v.telefono, { messageId: r.messageId, texto, enHilo: false });
      return 'texto';
    } catch (e) {
      if (datos && e instanceof WechatiaError && e.codigo === 'FUERA_24H') return this.conPlantilla(s, datos);
      this.log.warn(`aviso de aprobación por WhatsApp: ${(e as Error).message}`);
      return 'app';
    }
  }

  private async conPlantilla(
    s: SolicitudAvisada,
    d: { telefono: string; nombre: string },
  ): Promise<'plantilla' | 'app'> {
    try {
      const cli = await this.wa.cliente(s.corredoraId);
      if (!cli) return 'app';
      await cli.enviarPlantilla({
        telefono: d.telefono,
        nombre: d.nombre,
        etiqueta: ETIQUETA_APROBACION_PORTAL,
        campos: camposAvisoAprobacion(d.nombre, s.solicitud),
      });
      await this.enviados.registrar(s.corredoraId, d.telefono, { plantilla: true });
      return 'plantilla';
    } catch (e) {
      this.log.warn(`aviso de aprobación con plantilla: ${(e as Error).message}`);
      return 'app';
    }
  }
}
