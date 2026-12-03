// Soporte (asset-admin): las integraciones de CADA usuario de una corredora. Solo PLATAFORMA_REVISORES (SoporteService.exigir).
//  · GET    /soporte/usuario-integraciones?usuarioId=              todo lo del usuario: Portalfirma, WhatsApp y sus conexiones (Google…);
//  · PUT    /soporte/usuario-integraciones/portalfirma              { usuarioId, userId|null } su usuario (UUID) en la cuenta de Portalfirma
//                                                                   (va como userId en sendToSign y getAll: cada uno ve solo lo suyo);
//  · PUT    /soporte/usuario-integraciones/portalfirma/credenciales { usuarioId, id, customerId, email, password } credenciales propias
//                                                                   (se prueban antes de guardar; si no tiene, usa las de la corredora);
//  · DELETE /soporte/usuario-integraciones/portalfirma/credenciales?usuarioId=  vuelve a las de la corredora;
//  · PUT    /soporte/usuario-integraciones/whatsapp                 { usuarioId, telefono } vincula su celular sin «ASSET 1234»;
//  · DELETE /soporte/usuario-integraciones/whatsapp?usuarioId=      lo desvincula;
//  · DELETE /soporte/usuario-integraciones/conexion?usuarioId=&proveedor=  quita una conexión suya (p. ej. Google: él vuelve a conectar).
// Cada cambio queda en el log con el correo de quien lo hizo.
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Logger,
  NotFoundException,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { ZodPipe } from '../comun/zod.pipe';
import { UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { PortalfirmaApiService } from '../conexiones/portalfirma-api';
import { telNorm } from '../whatsapp/comun';
import { SoporteService } from './soporte';

const PF = 'portalfirma_api';
const NOMBRES: Record<string, string> = { google: 'Google (Calendar y Drive)' };

const usuarioQ = z.object({ usuarioId: z.uuid() });
const pfUsuarioB = z.object({ usuarioId: z.uuid(), userId: z.uuid().nullable() });
const pfCredB = z.object({
  usuarioId: z.uuid(),
  id: z.string().trim().min(4).max(200),
  customerId: z.string().trim().min(8).max(80),
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(200),
  apiUrl: z.url().optional(),
});
const waB = z.object({ usuarioId: z.uuid(), telefono: z.string().trim().min(8).max(30) });
const conexionQ = z.object({ usuarioId: z.uuid(), proveedor: z.string().trim().min(2).max(40) });

@Injectable()
export class SoporteUsuarioIntegracionesService {
  constructor(
    private readonly db: PrismaService,
    private readonly pf: PortalfirmaApiService,
  ) {}

  async usuario(usuarioId: string) {
    const u = await this.db.usuario.findUnique({
      where: { id: usuarioId },
      select: { id: true, nombre: true, corredoraId: true, telefono: true },
    });
    if (!u) throw new NotFoundException('No existe ese usuario.');
    return u;
  }

  async ver(usuarioId: string) {
    const u = await this.usuario(usuarioId);
    const [portalfirma, v, conexiones] = await Promise.all([
      this.pf.deUsuarioSoporte(u.corredoraId, u.id),
      this.db.waVinculo.findUnique({ where: { usuarioId: u.id } }),
      this.db.conexion.findMany({
        where: { corredoraId: u.corredoraId, dueno: u.id, proveedor: { not: PF } },
        orderBy: { conectadoEn: 'desc' },
      }),
    ]);
    return {
      usuario: { id: u.id, nombre: u.nombre, telefono: u.telefono ?? '' },
      portalfirma,
      whatsapp: v
        ? {
            telefono: v.telefono,
            activo: v.activo,
            vinculadoEn: v.vinculadoEn?.toISOString() ?? null,
            codigoPendiente: v.codigo,
          }
        : null,
      conexiones: conexiones.map((c) => ({
        proveedor: c.proveedor,
        nombre: NOMBRES[c.proveedor] ?? c.proveedor,
        estado: c.estado,
        cuenta: c.cuentaNombre ?? c.cuentaId ?? null,
        conectadoEn: c.conectadoEn.toISOString(),
        error: c.ultimoError,
      })),
    };
  }

  async vincularWhatsapp(usuarioId: string, telefono: string) {
    const u = await this.usuario(usuarioId);
    const t = telNorm(telefono);
    if (!t) throw new BadRequestException('El celular no es válido.');
    const otro = await this.db.waVinculo.findFirst({
      where: { corredoraId: u.corredoraId, telefonoNorm: t, usuarioId: { not: u.id } },
      include: { usuario: { select: { nombre: true } } },
    });
    if (otro)
      throw new BadRequestException(`Ese celular ya está vinculado a ${otro.usuario.nombre}: desvincúlalo primero.`);
    const datos = { telefono: telefono.trim(), telefonoNorm: t, codigo: null, activo: true, vinculadoEn: new Date() };
    await this.db.waVinculo.upsert({
      where: { usuarioId: u.id },
      create: { usuarioId: u.id, corredoraId: u.corredoraId, ...datos },
      // el contacto de wechatia/Meta se completa solo con su primer mensaje
      update: { ...datos, contactId: null },
    });
    return this.ver(u.id);
  }

  async desvincularWhatsapp(usuarioId: string) {
    const u = await this.usuario(usuarioId);
    await this.db.waVinculo.updateMany({
      where: { usuarioId: u.id },
      data: { telefono: null, telefonoNorm: null, contactId: null, codigo: null, activo: false, vinculadoEn: null },
    });
    return this.ver(u.id);
  }

  async quitarConexion(usuarioId: string, proveedor: string) {
    if (proveedor === PF) throw new BadRequestException('Portalfirma se cambia en su propia sección.');
    const u = await this.usuario(usuarioId);
    await this.db.conexion.deleteMany({ where: { corredoraId: u.corredoraId, dueno: u.id, proveedor } });
    return this.ver(u.id);
  }
}

@Controller('soporte/usuario-integraciones')
export class SoporteUsuarioIntegracionesController {
  private readonly log = new Logger('Soporte');
  constructor(
    private readonly s: SoporteUsuarioIntegracionesService,
    private readonly soporte: SoporteService,
    private readonly pf: PortalfirmaApiService,
  ) {}

  @Get()
  async ver(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(usuarioQ)) q: z.infer<typeof usuarioQ>) {
    await this.soporte.exigir(u);
    return this.s.ver(q.usuarioId);
  }

  @Put('portalfirma')
  async pfUsuario(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(pfUsuarioB)) b: z.infer<typeof pfUsuarioB>) {
    const correo = await this.soporte.exigir(u);
    const x = await this.s.usuario(b.usuarioId);
    this.log.log(`${correo} asigna el usuario de Portalfirma ${b.userId ?? '(ninguno)'} a ${x.id}`);
    await this.pf.asignarUsuarioPortalfirma(x.corredoraId, x.id, b.userId, u.sub);
    return this.s.ver(x.id);
  }

  @Put('portalfirma/credenciales')
  async pfCredenciales(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(pfCredB)) b: z.infer<typeof pfCredB>) {
    const correo = await this.soporte.exigir(u);
    const x = await this.s.usuario(b.usuarioId);
    this.log.log(`${correo} guarda credenciales propias de Portalfirma para ${x.id}`);
    const cred = { id: b.id, customerId: b.customerId, email: b.email, password: b.password, apiUrl: b.apiUrl };
    await this.pf.conectarUsuario(x.corredoraId, x.id, cred, u.sub);
    return this.s.ver(x.id);
  }

  @Delete('portalfirma/credenciales')
  async pfQuitar(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(usuarioQ)) q: z.infer<typeof usuarioQ>) {
    const correo = await this.soporte.exigir(u);
    const x = await this.s.usuario(q.usuarioId);
    this.log.log(`${correo} quita las credenciales propias de Portalfirma de ${x.id}`);
    await this.pf.quitarCredencialesUsuario(x.corredoraId, x.id, u.sub);
    return this.s.ver(x.id);
  }

  @Put('whatsapp')
  async wa(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(waB)) b: z.infer<typeof waB>) {
    const correo = await this.soporte.exigir(u);
    this.log.log(`${correo} vincula el WhatsApp de ${b.usuarioId}`);
    return this.s.vincularWhatsapp(b.usuarioId, b.telefono);
  }

  @Delete('whatsapp')
  async waQuitar(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(usuarioQ)) q: z.infer<typeof usuarioQ>) {
    const correo = await this.soporte.exigir(u);
    this.log.log(`${correo} desvincula el WhatsApp de ${q.usuarioId}`);
    return this.s.desvincularWhatsapp(q.usuarioId);
  }

  @Delete('conexion')
  async quitar(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(conexionQ)) q: z.infer<typeof conexionQ>) {
    const correo = await this.soporte.exigir(u);
    this.log.log(`${correo} quita la conexión ${q.proveedor} de ${q.usuarioId}`);
    return this.s.quitarConexion(q.usuarioId, q.proveedor);
  }
}
