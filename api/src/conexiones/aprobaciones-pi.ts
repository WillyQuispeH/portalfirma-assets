/* eslint-disable @typescript-eslint/no-unsafe-assignment -- portales y datos: JSON de la app (sin tipo) */
// Aprobación del administrador en Portal Inmobiliario (pedido de la reunión del 2026-12-02): lo que un CORREDOR hace en Portal
// Inmobiliario (publicar, actualizar, pausar, reactivar, finalizar) no va directo al portal: queda PENDIENTE y se avisa a
// los administradores. Lo que hace el administrador va directo.
//  · KonverService.llamar (POST /v1/konver/api) desvía aquí esas llamadas de un corredor: guarda la solicitud (colección
//    «aprobaciones_pi» de registros, una por propiedad + operación + acción: repetirla la renueva), avisa a los administradores y
//    responde { status: 202, cuerpo: { pendiente } }. La app marca la propiedad (portales.pi[op].pendientes[acción]) para que
//    se vea en la ficha (la marca la pone y la quita la app, como todo cambio de los avisos: sin choques de versión).
//  · El administrador aprueba desde su app: la app hace la acción con SUS permisos (directo a KONVER, con los datos al día),
//    quita la marca y llama POST /v1/konver/aprobaciones/resolver; si rechaza, solo eso. Al corredor le llega un aviso.
//  · La publicación automática del servidor (publicacion-auto.ts) también: si la propiedad la editó un corredor, en vez de
//    publicar pide aprobación con pedir() (y ahí el servidor sí marca la propiedad: la app no está en medio).
//  · A cada administrador le llega además un WhatsApp (whatsapp/aviso-aprobacion.ts: texto o plantilla).
//  · Responder preguntas y TOCTOC no pasan por aquí.
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { ZodPipe } from '../comun/zod.pipe';
import { esAdmin } from '../comun/asignados';
import { AvisosService } from '../avisos/avisos';
import { AvisoAprobacionService } from '../whatsapp/aviso-aprobacion';

const COLECCION = 'aprobaciones_pi';
export type AccionPI = 'publicar' | 'actualizar' | 'pausar' | 'activar' | 'finalizar';
const TEXTO: Record<AccionPI, string> = {
  publicar: 'publicar',
  actualizar: 'actualizar el aviso de',
  pausar: 'pausar el aviso de',
  activar: 'reactivar el aviso de',
  finalizar: 'finalizar el aviso de',
};
type J = Record<string, any>;

/** la acción en Portal Inmobiliario de una llamada a KONVER; null si no toca Portal Inmobiliario o no cambia nada */
export function accionPI(metodo: string, ruta: string, cuerpo: unknown): AccionPI | null {
  const camino = ruta.split('?')[0];
  if (metodo === 'POST' && camino === '/v1/propiedades') {
    const d = (cuerpo as { destinos?: unknown } | null)?.destinos;
    return Array.isArray(d) && d.includes('portal_inmobiliario') ? 'publicar' : null;
  }
  if (metodo === 'PATCH' && /^\/v1\/portal-inmobiliario\/propiedades\/[A-Za-z0-9]+$/.test(camino)) return 'actualizar';
  const m = /^\/v1\/portal-inmobiliario\/propiedades\/[A-Za-z0-9]+\/(pausar|activar|finalizar)$/.exec(camino);
  return metodo === 'POST' && m ? (m[1] as AccionPI) : null;
}

export const contextoEsquema = z.object({
  propiedadId: z.string().trim().min(1).max(80),
  op: z.enum(['venta', 'arriendo']),
});
const resolverEsquema = contextoEsquema.extend({
  accion: z.enum(['publicar', 'actualizar', 'pausar', 'activar', 'finalizar']),
  aprobada: z.boolean(),
  /** si se aprobó pero el portal rechazó la acción: el motivo (la solicitud queda resuelta igual y el corredor lo sabe) */
  error: z.string().trim().max(400).optional(),
});

@Injectable()
export class AprobacionesPiService {
  constructor(
    private readonly db: PrismaService,
    private readonly avisos: AvisosService,
    private readonly wa: AvisoAprobacionService,
  ) {}

  private id = (propiedadId: string, op: string, accion: string) => `${propiedadId}:${op}:${accion}`.slice(0, 200);

  /** un corredor pide una acción en Portal Inmobiliario: queda pendiente y se avisa a los administradores */
  async solicitar(u: UsuarioToken, accion: AccionPI, ctx: z.infer<typeof contextoEsquema> | undefined) {
    if (!ctx)
      throw new ForbiddenException(
        'En Portal Inmobiliario, lo que hace un corredor lo aprueba el administrador: actualiza Asset para enviar la solicitud.',
      );
    const r = await this.pedir(u.corredoraId, u.sub, accion, ctx, false);
    if (!r) throw new BadRequestException('No encontré esa propiedad.');
    return {
      status: 202,
      cuerpo: { pendiente: true, accion, por: r.por, mensaje: 'Quedó pendiente: el administrador debe aprobarlo.' },
    };
  }

  /** guarda la solicitud y avisa a los administradores (app + WhatsApp). marcar: el servidor marca la propiedad (publicación
   *  automática); desde la app la marca la pone la app. null si la propiedad no existe. */
  async pedir(
    corredoraId: string,
    porId: string,
    accion: AccionPI,
    ctx: z.infer<typeof contextoEsquema>,
    marcar: boolean,
  ): Promise<{ por: string } | null> {
    const u = { corredoraId, sub: porId };
    const [prop, yo, admins] = await Promise.all([
      this.db.propiedad.findFirst({
        where: { id: ctx.propiedadId, corredoraId: u.corredoraId, eliminadoEn: null },
        select: { id: true, codigo: true, titulo: true, portales: true },
      }),
      this.db.usuario.findUnique({ where: { id: u.sub }, select: { nombre: true } }),
      this.db.usuario.findMany({
        where: { corredoraId: u.corredoraId, rol: 'ADMIN', activo: true },
        select: { id: true },
      }),
    ]);
    if (!prop) return null;
    const en = new Date().toISOString();
    const porNombre = yo?.nombre || 'Un corredor';
    const datos = {
      estado: 'pendiente',
      accion,
      propiedadId: prop.id,
      op: ctx.op,
      codigo: prop.codigo,
      porId: u.sub,
      porNombre,
      en,
    };
    const id = this.id(prop.id, ctx.op, accion);
    await this.db.registro.upsert({
      where: { corredoraId_coleccion_id: { corredoraId: u.corredoraId, coleccion: COLECCION, id } },
      create: { corredoraId: u.corredoraId, coleccion: COLECCION, id, datos, creadoPorId: u.sub },
      update: { datos, eliminadoEn: null, version: { increment: 1 } },
    });
    if (marcar) {
      const portales: J = { ...((prop.portales as J) ?? {}) };
      const pi: J = { ...(portales.pi || {}) };
      const a: J = { ...(pi[ctx.op] || {}) };
      a.pendientes = { ...(a.pendientes || {}), [accion]: { en, por: porNombre } };
      pi[ctx.op] = a;
      portales.pi = pi;
      await this.db.propiedad.update({ where: { id: prop.id }, data: { portales, version: { increment: 1 } } });
    }
    const solicitud = `${porNombre} pide ${TEXTO[accion]} ${prop.codigo || prop.titulo || 'una propiedad'} (${ctx.op})`;
    const texto = `${solicitud} en Portal Inmobiliario: apruébalo o recházalo en la ficha de la propiedad.`;
    await this.avisos.crear(
      admins.map((a) => ({
        corredoraId: u.corredoraId,
        usuarioId: a.id,
        tipo: 'pi_aprobacion',
        texto,
        datos: { propiedadId: prop.id, op: ctx.op, accion },
      })),
    );
    for (const a of admins)
      if (a.id !== porId) void this.wa.avisar({ corredoraId, usuarioId: a.id, solicitud }).catch(() => null);
    return { por: porNombre };
  }

  /** las solicitudes pendientes: el administrador ve todas; el corredor, las suyas */
  async listar(u: UsuarioToken) {
    const l = await this.db.registro.findMany({
      where: { corredoraId: u.corredoraId, coleccion: COLECCION, eliminadoEn: null },
      orderBy: { actualizadoEn: 'desc' },
      take: 200,
    });
    return {
      items: l
        .map((r): J => ({ id: r.id, ...(r.datos as J) }))
        .filter((r) => r.estado === 'pendiente' && (esAdmin(u) || r.porId === u.sub)),
    };
  }

  /** el administrador aprobó (su app ya hizo la acción en el portal) o rechazó: queda resuelta y se avisa a quien la pidió */
  async resolver(u: UsuarioToken, b: z.infer<typeof resolverEsquema>) {
    if (!esAdmin(u)) throw new ForbiddenException('Las acciones en Portal Inmobiliario las aprueba el administrador.');
    const id = this.id(b.propiedadId, b.op, b.accion);
    const r = await this.db.registro.findUnique({
      where: { corredoraId_coleccion_id: { corredoraId: u.corredoraId, coleccion: COLECCION, id } },
    });
    const d = (r?.datos as J) ?? {};
    if (r && d.estado === 'pendiente')
      await this.db.registro.update({
        where: { corredoraId_coleccion_id: { corredoraId: u.corredoraId, coleccion: COLECCION, id } },
        data: {
          datos: {
            ...d,
            estado: b.aprobada ? (b.error ? 'fallida' : 'aprobada') : 'rechazada',
            resueltaPor: u.sub,
            resueltaEn: new Date().toISOString(),
            ...(b.error ? { error: b.error } : {}),
          },
          eliminadoEn: new Date(),
        },
      });
    if (d.porId && d.porId !== u.sub) {
      const que = `${TEXTO[b.accion]} ${d.codigo || 'la propiedad'} (${b.op}) en Portal Inmobiliario`;
      const texto = !b.aprobada
        ? `El administrador rechazó ${que}.`
        : b.error
          ? `El administrador aprobó ${que}, pero el portal no lo aceptó: ${b.error}`
          : `El administrador aprobó ${que}: ya está hecho.`;
      await this.avisos.crear({
        corredoraId: u.corredoraId,
        usuarioId: d.porId,
        tipo: 'pi_aprobacion',
        texto: texto.charAt(0).toUpperCase() + texto.slice(1),
        datos: { propiedadId: b.propiedadId, op: b.op, accion: b.accion },
      });
    }
    return { ok: true };
  }
}

/** /v1/konver/aprobaciones — las acciones de corredores en Portal Inmobiliario que esperan al administrador */
@Controller('konver/aprobaciones')
export class AprobacionesPiController {
  constructor(private readonly s: AprobacionesPiService) {}

  @Get()
  listar(@UsuarioActual() u: UsuarioToken) {
    return this.s.listar(u);
  }

  @Post('resolver')
  @HttpCode(200)
  resolver(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(resolverEsquema)) b: z.infer<typeof resolverEsquema>) {
    return this.s.resolver(u, b);
  }
}
