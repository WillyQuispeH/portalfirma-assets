/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-base-to-string, @typescript-eslint/no-explicit-any -- respuestas de KONVER y propiedades en el formato de la app (JSON sin tipo) */
// Integraciones para soporte: /v1/soporte/integraciones. Qué tiene conectado cada corredora (Convecta, KONVER con Portal
// Inmobiliario y TOCTOC, wechatia, Mercado Libre directo, Google, Portalfirma…), cuántas propiedades tiene en cada portal y
// la publicación automática (activarla, revisar ahora lo publicado, publicar ahora y el último informe).
// Nunca devuelve llaves ni tokens. Solo entran los correos de PLATAFORMA_REVISORES.
//  · GET  /soporte/integraciones?corredoraId=
//  · PUT  /soporte/integraciones/mensajeria         { corredoraId, proveedor: 'WECHATIA' | 'CANALES' }  quién maneja los mensajes
//                                                   (wechatia o asset-channels/Meta propio); el escritorio muestra los botones que corresponden
//  · POST /soporte/integraciones/publicacion-auto   { corredoraId, activo }
//  · POST /soporte/integraciones/detectar           { corredoraId }   revisa lo publicado en los portales (no publica)
//  · POST /soporte/integraciones/publicar           { corredoraId }   publica lo que falte (en segundo plano)
//  · PUT/DELETE /soporte/integraciones/chilepropiedades  { corredoraId, token? }  token de la API de contactos
//  · POST /soporte/integraciones/chilepropiedades/revisar { corredoraId }   lee ahora los contactos nuevos
//  · POST /soporte/integraciones/convecta           { corredoraId }   importa la cartera de Convecta de esa corredora
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Logger,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { ZodPipe } from '../comun/zod.pipe';
import { UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { SoporteService } from './soporte';
import { KonverService } from '../conexiones/konver';
import { ConvectaService } from '../propiedades/convecta';
import { WechatiaService } from '../whatsapp/wechatia';
import { PublicacionAutoService } from '../conexiones/publicacion-auto';
import { PropiedadesService } from '../propiedades/propiedades.service';
import { ChilepropiedadesService } from '../conexiones/chilepropiedades';

const corredoraQ = z.object({ corredoraId: z.uuid() });
const activarB = z.object({ corredoraId: z.uuid(), activo: z.boolean() });
const mensajeriaB = z.object({ corredoraId: z.uuid(), proveedor: z.enum(['WECHATIA', 'CANALES']) });
const tokenB = z.object({ corredoraId: z.uuid(), token: z.string().trim().min(16).max(200) });
type J = Record<string, any>;

const NOMBRES: Record<string, string> = {
  convecta: 'Convecta',
  konver: 'KONVER (portales)',
  wechatia: 'wechatia (WhatsApp)',
  mercadolibre: 'Mercado Libre directo',
  portalfirma: 'Portalfirma',
  portalfirma_api: 'Portalfirma (API)',
  google_drive: 'Google Drive',
  google_calendar: 'Google Calendar',
  google: 'Google',
};
const PORTALES: [string, string][] = [
  ['pi', 'Portal Inmobiliario'],
  ['toctoc', 'TOCTOC'],
  ['chilepropiedades', 'Chilepropiedades'],
  ['broku', 'Broku'],
  ['yapo', 'Yapo'],
];
const PUBLICADO = ['active', 'publicada', 'en_feed'];

@Injectable()
export class SoporteIntegracionesService {
  private readonly log = new Logger('SoporteIntegraciones');

  constructor(
    private readonly db: PrismaService,
    private readonly konver: KonverService,
    private readonly convecta: ConvectaService,
    private readonly wechatia: WechatiaService,
    private readonly auto: PublicacionAutoService,
    private readonly cp: ChilepropiedadesService,
  ) {}

  /** quién maneja los mensajes de la corredora: wechatia (lo de hoy) o asset-channels (Meta propio) */
  async cambiarMensajeria(corredoraId: string, proveedor: 'WECHATIA' | 'CANALES') {
    const c = await this.db.corredora.findUnique({ where: { id: corredoraId }, select: { id: true, nombre: true } });
    if (!c) throw new BadRequestException('La corredora no existe.');
    await this.db.corredora.update({ where: { id: corredoraId }, data: { mensajeria: proveedor } });
    this.log.warn(`mensajería de ${c.nombre} (${corredoraId}) → ${proveedor}`);
    return { mensajeria: proveedor };
  }

  async ver(corredoraId: string) {
    const cp = await this.cp.estado(corredoraId);
    const [conexiones, props, cfgFila, auto, claveConvecta, numeroWa] = await Promise.all([
      this.db.conexion.findMany({ where: { corredoraId }, orderBy: [{ proveedor: 'asc' }, { conectadoEn: 'desc' }] }),
      this.db.propiedad.findMany({
        where: { corredoraId, eliminadoEn: null, archivada: false },
        select: { portales: true, venta: true, arriendo: true },
      }),
      this.db.registro.findUnique({
        where: { corredoraId_coleccion_id: { corredoraId, coleccion: 'corredora_config', id: 'corredora' } },
        select: { datos: true },
      }),
      this.auto.estado(corredoraId),
      this.convecta.claveDe(corredoraId).catch(() => null),
      this.wechatia.numeroEmpresa(corredoraId).catch(() => null),
    ]);
    const usuarios = new Map(
      (
        await this.db.usuario.findMany({
          where: { id: { in: conexiones.map((c) => c.usuarioId).filter((x): x is string => !!x) } },
          select: { id: true, nombre: true },
        })
      ).map((u) => [u.id, u.nombre]),
    );
    const cfg = (cfgFila?.datos ?? {}) as J;

    // KONVER en vivo: qué cuentas de portales tiene conectadas
    let konver: J | null = null;
    const r = await this.konver
      .pedirCorredora(corredoraId, { metodo: 'GET', ruta: '/v1/cuenta' })
      .catch((e: Error) => ({ status: 502, cuerpo: { detail: { mensaje: e.message } } }));
    if (r) {
      const c = r.cuerpo as J;
      konver =
        r.status === 200
          ? {
              ok: true,
              cliente: c?.cliente ?? null,
              cupo: c?.cupo_propiedades_por_portal ?? null,
              pi: {
                conectado: !!c?.portal_inmobiliario?.conectado,
                nickname: c?.portal_inmobiliario?.nickname ?? null,
                tipoUsuario: c?.portal_inmobiliario?.tipo_usuario ?? null,
                tipos: (c?.portal_inmobiliario?.tipos_publicacion ?? []) as J[],
              },
              toctoc: {
                conectado: !!c?.toctoc?.conectado,
                planActivo: c?.toctoc?.plan_activo !== false,
                ambiente: c?.toctoc?.llaves?.ambiente ?? null,
              },
            }
          : { ok: false, error: r.status === 401 ? 'KONVER rechazó la llave.' : `KONVER respondió ${r.status}.` };
    }

    // cuántas propiedades hay en cada portal (según lo anotado en cada propiedad)
    const porPortal = PORTALES.map(([id, nombre]) => {
      let publicados = 0;
      let pausados = 0;
      let vinculados = 0;
      let conError = 0;
      for (const p of props) {
        for (const op of ['venta', 'arriendo']) {
          const a = (p.portales as J)?.[id]?.[op];
          if (!a) continue;
          if (PUBLICADO.includes(a.status)) publicados++;
          else if (['paused', 'pausada'].includes(a.status)) pausados++;
          if (a.vinculado) vinculados++;
          if (a.error) conError++;
        }
      }
      const feed = !['pi', 'toctoc'].includes(id);
      return {
        id,
        nombre,
        via: feed ? 'feed' : 'konver',
        conectado: feed
          ? cfg.portales?.[id]?.activo === true
          : id === 'pi'
            ? !!konver?.pi?.conectado
            : !!konver?.toctoc?.conectado,
        pausado: feed && ['chilepropiedades', 'broku'].includes(id),
        publicados,
        pausados,
        vinculados,
        conError,
      };
    });

    const conexion = (prov: string) => conexiones.find((c) => c.proveedor === prov && c.dueno === 'corredora');
    const mensajeria =
      (await this.db.corredora.findUnique({ where: { id: corredoraId }, select: { mensajeria: true } }))?.mensajeria ??
      'WECHATIA';
    return {
      mensajeria,
      propiedades: props.length,
      resumen: [
        {
          id: 'convecta',
          nombre: 'Convecta',
          conectado: !!claveConvecta,
          detalle: conexion('convecta') ? 'clave propia' : claveConvecta ? 'clave del servidor' : 'sin conectar',
        },
        {
          id: 'konver',
          nombre: 'KONVER (portales)',
          conectado: !!konver?.ok,
          detalle: konver ? (konver.ok ? konver.cliente || 'conectado' : konver.error) : 'sin llave',
        },
        {
          id: 'pi',
          nombre: 'Portal Inmobiliario',
          conectado: !!konver?.pi?.conectado,
          detalle: konver?.pi?.conectado ? `cuenta ${konver.pi.nickname ?? ''}`.trim() : 'sin conectar',
        },
        {
          id: 'toctoc',
          nombre: 'TOCTOC',
          conectado: !!konver?.toctoc?.conectado,
          detalle: konver?.toctoc?.conectado
            ? konver.toctoc.planActivo
              ? 'plan activo'
              : 'sin plan activo'
            : 'sin conectar',
        },
        {
          id: 'wechatia',
          nombre: 'WhatsApp (wechatia)',
          conectado: conexion('wechatia')?.estado === 'activa',
          detalle: numeroWa ?? (conexion('wechatia') ? conexion('wechatia')!.estado : 'sin conectar'),
        },
        {
          id: 'chilepropiedades',
          nombre: 'Chilepropiedades (contactos)',
          conectado: cp.conectado,
          detalle: cp.conectado
            ? `${cp.leads} contactos recibidos${cp.ultimaSync ? '' : ' · aún sin leer'}`
            : cp.error || 'sin token',
        },
      ],
      konver,
      portales: porPortal,
      conexiones: conexiones.map((c) => ({
        id: c.id,
        proveedor: c.proveedor,
        nombre: NOMBRES[c.proveedor] ?? c.proveedor,
        de: c.dueno === 'corredora' ? 'Corredora' : (usuarios.get(c.usuarioId ?? '') ?? 'Usuario'),
        estado: c.estado,
        cuenta: c.cuentaNombre ?? c.cuentaId ?? null,
        conectadoEn: c.conectadoEn.toISOString(),
        expiraEn: c.expiraEn?.toISOString() ?? null,
        error: c.ultimoError,
      })),
      contacto: {
        whatsapp: numeroWa ?? cfg.contacto?.whatsapp ?? null,
        email: cfg.contacto?.email ?? null,
        tipoAviso: cfg.ml?.tipoAviso ?? 'silver',
      },
      publicacionAuto: auto,
      chilepropiedades: cp,
    };
  }
}

@Controller('soporte/integraciones')
export class SoporteIntegracionesController {
  private readonly log = new Logger('Soporte');
  constructor(
    private readonly s: SoporteIntegracionesService,
    private readonly auto: PublicacionAutoService,
    private readonly soporte: SoporteService,
    private readonly props: PropiedadesService,
    private readonly cp: ChilepropiedadesService,
  ) {}

  @Put('chilepropiedades')
  async cpToken(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(tokenB)) b: z.infer<typeof tokenB>) {
    const correo = await this.soporte.exigir(u);
    this.log.log(`${correo} guarda el token de Chilepropiedades de la corredora ${b.corredoraId}`);
    return this.cp.guardarToken(b.corredoraId, b.token, u.sub);
  }

  @Delete('chilepropiedades')
  async cpQuitar(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(corredoraQ)) q: z.infer<typeof corredoraQ>) {
    await this.soporte.exigir(u);
    return this.cp.quitarToken(q.corredoraId);
  }

  @Post('chilepropiedades/revisar')
  async cpRevisar(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(corredoraQ)) b: z.infer<typeof corredoraQ>) {
    await this.soporte.exigir(u);
    try {
      const r = await this.cp.revisarCorredora(b.corredoraId);
      return { ...r, estado: await this.cp.estado(b.corredoraId) };
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }

  @Get()
  async ver(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(corredoraQ)) q: z.infer<typeof corredoraQ>) {
    await this.soporte.exigir(u);
    return this.s.ver(q.corredoraId);
  }

  @Put('mensajeria')
  async mensajeria(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(mensajeriaB)) b: z.infer<typeof mensajeriaB>) {
    await this.soporte.exigir(u);
    return this.s.cambiarMensajeria(b.corredoraId, b.proveedor);
  }

  @Post('publicacion-auto')
  async activar(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(activarB)) b: z.infer<typeof activarB>) {
    await this.soporte.exigir(u);
    return this.auto.activar(b.corredoraId, b.activo, u.sub);
  }

  @Post('detectar')
  async detectar(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(corredoraQ)) b: z.infer<typeof corredoraQ>) {
    await this.soporte.exigir(u);
    return this.auto.detectarAhora(b.corredoraId);
  }

  /**
   * Soporte importa la cartera de Convecta de una corredora: lo mismo que «Importar desde Convecta» de su administrador,
   * con la cuenta de Convecta de ESA corredora. Queda en el historial a nombre de quien lo hizo desde soporte.
   */
  @Post('convecta')
  async convecta(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(corredoraQ)) b: z.infer<typeof corredoraQ>) {
    const correo = await this.soporte.exigir(u);
    this.log.log(`${correo} importa Convecta en la corredora ${b.corredoraId}`);
    const r = await this.props.importarConvecta({ ...u, corredoraId: b.corredoraId, rol: 'ADMIN' });
    return {
      total: r.total,
      nuevas: r.nuevas,
      actualizadas: r.actualizadas,
      sinCambios: r.sinCambios,
      personas: r.personas,
      captadores: r.captadores,
      sinCaptador: r.sinCaptador,
      sinCorredor: r.sinCorredor,
    };
  }

  @Post('publicar')
  async publicar(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(corredoraQ)) b: z.infer<typeof corredoraQ>) {
    await this.soporte.exigir(u);
    return this.auto.publicarAhora(b.corredoraId);
  }
}
