// Acciones del asistente de WhatsApp que fallaron por un error del servidor (tabla wa_fallos, la llena EquipoService).
// Soporte las ve y las reintenta desde asset-admin (ver soporte/soporte-wa.ts: /soporte/wa/fallos):
//  · reintentar: vuelve la conversación al punto del fallo, arma de nuevo lo que el corredor ya había confirmado y repite su
//    último mensaje; el asistente le responde por WhatsApp como si nada hubiera pasado (y la conversación sigue normal);
//  · descartar: el fallo ya no importa (por ejemplo, el corredor lo resolvió por su cuenta).
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EquipoService } from './equipo';
import { WechatiaService } from './wechatia';

const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : String(e));
const REINTENTABLES = ['pendiente', 'fallido_de_nuevo'];

@Injectable()
export class FallosWaService {
  private readonly log = new Logger('FallosWa');
  constructor(
    private readonly db: PrismaService,
    private readonly equipo: EquipoService,
    private readonly wa: WechatiaService,
  ) {}

  /** los fallos de una corredora: los pendientes primero y lo reciente de lo ya atendido */
  async lista(corredoraId: string) {
    const filas = await this.db.waFallo.findMany({
      where: { corredoraId, estado: { not: 'reintentado_antes' } },
      orderBy: [{ id: 'desc' }],
      take: 60,
    });
    const usuarios = await this.db.usuario.findMany({
      where: { id: { in: [...new Set(filas.map((f) => f.usuarioId))] } },
      select: { id: true, nombre: true },
    });
    const nombre = new Map(usuarios.map((u) => [u.id, u.nombre]));
    const orden = (e: string) => (e === 'pendiente' || e === 'reintentando' ? 0 : 1);
    return filas
      .map((f) => ({
        id: String(f.id),
        usuarioId: f.usuarioId,
        usuario: nombre.get(f.usuarioId) ?? 'Usuario eliminado',
        asistente: f.persona,
        herramienta: f.herramienta,
        error: f.error,
        mensaje: f.texto,
        estado: f.estado,
        intentos: f.intentos,
        creadoEn: f.creadoEn.toISOString(),
        reintentadoEn: f.reintentadoEn?.toISOString() ?? null,
        reintentadoPor: f.reintentadoPor,
      }))
      .sort((a, b) => orden(a.estado) - orden(b.estado));
  }

  private async cargar(corredoraId: string, id: string) {
    if (!/^\d{1,18}$/.test(id)) throw new NotFoundException('No encontré ese fallo.');
    const f = await this.db.waFallo.findFirst({ where: { id: BigInt(id), corredoraId } });
    if (!f) throw new NotFoundException('No encontré ese fallo.');
    return f;
  }

  async reintentar(corredoraId: string, id: string, quien: string) {
    const f = await this.cargar(corredoraId, id);
    // un solo clic a la vez: pasa a «reintentando» o no pasa
    const tomado = await this.db.waFallo.updateMany({ where: { id: f.id, estado: { in: REINTENTABLES } }, data: { estado: 'reintentando' } });
    if (!tomado.count) throw new BadRequestException(f.estado === 'reintentando' ? 'Ya se está reintentando.' : 'Este fallo ya se atendió.');
    this.log.log(`${quien} reintenta el fallo ${id} (${f.herramienta}, corredora ${corredoraId})`);
    try {
      const v = await this.db.waVinculo.findUnique({ where: { usuarioId: f.usuarioId } });
      if (!v?.activo || !v.contactId) throw new Error('Ese usuario ya no tiene su celular vinculado: no hay a quién responderle por WhatsApp.');
      const wa = await this.wa.cliente(corredoraId);
      if (!wa) throw new Error('La corredora no tiene WhatsApp conectado.');
      await this.equipo.reintentar(wa, f, v);
    } catch (e) {
      await this.db.waFallo.update({ where: { id: f.id }, data: { estado: 'pendiente', error: mensajeDe(e).slice(0, 1000) } });
      this.log.warn(`reintento del fallo ${id}: ${mensajeDe(e)}`);
      throw new BadRequestException(`No se pudo reintentar: ${mensajeDe(e)}`);
    }
    // si al repetirlo la herramienta volvió a fallar, EquipoService anotó un fallo nuevo (este ya no estaba «pendiente»)
    const otro = await this.db.waFallo.findFirst({ where: { usuarioId: f.usuarioId, herramienta: f.herramienta, estado: 'pendiente', id: { gt: f.id } } });
    if (otro) {
      await this.db.waFallo.update({ where: { id: f.id }, data: { estado: 'reintentado_antes', reintentadoEn: new Date(), reintentadoPor: quien } });
      return { resuelto: false, error: otro.error };
    }
    await this.db.waFallo.update({ where: { id: f.id }, data: { estado: 'resuelto', reintentadoEn: new Date(), reintentadoPor: quien } });
    return { resuelto: true, error: null };
  }

  async descartar(corredoraId: string, id: string, quien: string) {
    const f = await this.cargar(corredoraId, id);
    const r = await this.db.waFallo.updateMany({
      where: { id: f.id, estado: { in: REINTENTABLES } },
      data: { estado: 'descartado', reintentadoPor: quien, reintentadoEn: new Date() },
    });
    if (!r.count) throw new BadRequestException('Este fallo ya se atendió.');
    return { ok: true };
  }
}
