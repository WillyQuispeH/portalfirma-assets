// Soporte: crear corredoras y dejarles listo su WhatsApp de Meta propio (asset-admin). Solo entran los correos de
// PLATAFORMA_REVISORES; nunca devuelve tokens.
//  · POST /soporte/corredoras                       { nombre, rut?, mensajeria?, admin: { nombre, email, clave? } } → la corredora
//                                                   y su primer administrador (clave temporal que debe cambiar al entrar);
//  · GET  /soporte/meta/whatsapp?corredoraId=       la cuenta de WhatsApp conectada, sus números, y el estado en Meta de cada
//                                                   plantilla de Asset (plantillas-catalogo.ts);
//  · POST /soporte/meta/whatsapp/enlace             { corredoraId } → enlace para que la corredora conecte SU número (registro de
//                                                   WhatsApp de Meta: inicia sesión quien administra su negocio);
//  · PUT  /soporte/meta/whatsapp/numero             { corredoraId, numeroId } el número desde el que envía Asset;
//  · POST /soporte/meta/whatsapp/plantillas         { corredoraId, nombres? } envía a revisión de Meta las plantillas que faltan
//                                                   en la cuenta de esa corredora (todas, o las nombradas);
//  · GET  /soporte/meta/whatsapp/plantillas?corredoraId=  todas las de su cuenta con su texto, y las versiones de las de Asset;
//  · POST …/plantillas/reenviar { corredoraId, nombre }   una de Asset rechazada vuelve a revisión con nombre nuevo (_v2, _v3…);
//  · POST …/plantillas/propia   { corredoraId, nombre, categoria, cuerpo, ejemplos, botones } una propia de la corredora;
//  · DELETE …/plantillas?corredoraId=&nombre=        borrar una plantilla de su cuenta.
// Las plantillas viven en la cuenta de WhatsApp Business de cada corredora: nunca en la de Portalfirma.
/* eslint-disable @typescript-eslint/no-unsafe-member-access -- respuestas JSON de channels */
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  Logger,
  Post,
  Put,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { ZodPipe } from '../comun/zod.pipe';
import { UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { hashClave } from '../auth/clave';
import { formatearRut, limpiarRut, rutValido } from '../comun/texto';
import type { Env } from '../config/env';
import { SoporteService } from './soporte';
import { ChannelsService } from '../canales/channels';
import {
  PLANTILLAS,
  construirComponentes,
  mejorVersion,
  nombreVersion,
  plantillaParaMeta,
  validarPropia,
  versionDe,
} from '../canales/plantillas-catalogo';

const corredoraQ = z.object({ corredoraId: z.uuid() });
const crearB = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre de la corredora.').max(120),
  rut: z.string().trim().max(20).optional(),
  mensajeria: z.enum(['WECHATIA', 'CANALES']).default('CANALES'),
  admin: z.object({
    nombre: z.string().trim().min(2, 'Escribe el nombre del administrador.').max(120),
    email: z.email('El correo del administrador no es válido.'),
    clave: z.string().min(8, 'La clave debe tener al menos 8 caracteres.').max(100).optional(),
  }),
});
const numeroB = z.object({ corredoraId: z.uuid(), numeroId: z.string().trim().min(5).max(40) });
const plantillasB = z.object({ corredoraId: z.uuid(), nombres: z.array(z.string().max(120)).max(50).optional() });
const nombrePlantillaB = z.object({ corredoraId: z.uuid(), nombre: z.string().trim().min(1).max(120) });
const propiaB = z.object({
  corredoraId: z.uuid(),
  nombre: z.string().trim().min(1).max(60),
  categoria: z.enum(['UTILITY', 'MARKETING']),
  cuerpo: z.string().trim().min(1).max(1100),
  ejemplos: z.array(z.string().max(200)).max(20).default([]),
  botones: z.array(z.string().max(40)).max(3).default([]),
});

type J = Record<string, any>;

@Injectable()
export class SoporteMetaService {
  private readonly log = new Logger('SoporteMeta');
  private readonly apiUrl: string;

  constructor(
    private readonly db: PrismaService,
    private readonly channels: ChannelsService,
    config: ConfigService<Env, true>,
  ) {
    this.apiUrl = config.get('API_URL_PUBLICA', { infer: true });
  }

  // ---------------------------------------------------------------- crear corredora
  async crear(correo: string, b: z.infer<typeof crearB>) {
    const rut = b.rut?.trim() ? limpiarRut(b.rut) : '';
    if (rut && !rutValido(rut)) throw new BadRequestException('El RUT de la corredora no es válido.');
    const email = b.admin.email.trim().toLowerCase();
    if (await this.db.usuario.findUnique({ where: { email }, select: { id: true } }))
      throw new ConflictException('Ya existe un usuario con ese correo.');
    const clave = b.admin.clave ?? randomBytes(9).toString('base64url'); // 12 caracteres
    try {
      const r = await this.db.$transaction(async (tx) => {
        const c = await tx.corredora.create({
          data: { nombre: b.nombre, rut: rut ? formatearRut(rut) : null, mensajeria: b.mensajeria },
        });
        await tx.usuario.create({
          data: {
            corredoraId: c.id,
            email,
            nombre: b.admin.nombre,
            hashClave: await hashClave(clave),
            rol: 'ADMIN',
            debeCambiarClave: true,
          },
        });
        return c;
      });
      this.log.warn(`${correo} creó la corredora «${r.nombre}» (${r.id}), mensajería ${b.mensajeria}`);
      return {
        id: r.id,
        nombre: r.nombre,
        rut: r.rut,
        mensajeria: r.mensajeria,
        admin: { nombre: b.admin.nombre, email, claveTemporal: clave },
      };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException('Ya existe una corredora con ese RUT o un usuario con ese correo.');
      throw e;
    }
  }

  // ---------------------------------------------------------------- WhatsApp de Meta
  private exigirDisponible() {
    if (!this.channels.configurado)
      throw new ServiceUnavailableException('Las integraciones con Meta no están activas en este servidor.');
  }

  async estado(corredoraId: string) {
    const c = await this.db.corredora.findUnique({
      where: { id: corredoraId },
      select: { nombre: true, mensajeria: true },
    });
    if (!c) throw new BadRequestException('La corredora no existe.');
    const base = { nombre: c.nombre, mensajeria: c.mensajeria, disponible: this.channels.configurado };
    const catalogo = PLANTILLAS.map((p) => ({
      nombre: p.nombre,
      titulo: p.titulo,
      uso: p.uso,
      categoria: p.categoria,
      cuerpo: p.cuerpo,
      variables: p.variables,
      botones: (p.botones ?? []).map((x) => x.texto),
      estado: 'SIN_ENVIAR',
      motivo: null as string | null,
      /** cómo se llama en Meta la versión vigente (p. ej. asset_x_v2) */
      nombreMeta: null as string | null,
    }));
    if (!this.channels.configurado)
      return { ...base, conectado: false, waba: null, numeros: [], plantillas: catalogo, otras: [], error: null };

    const con = await this.channels.interno('GET', `conexiones?corredoraId=${corredoraId}`);
    const conexiones = (con.status === 200 && Array.isArray(con.json) ? con.json : []) as J[];
    const wa = conexiones.filter((x) => x.tipo === 'WHATSAPP' && x.estado === 'ACTIVA');
    const activos = wa.flatMap((x) => (x.activos ?? []) as J[]);
    const waba = activos.find((a) => a.tipo === 'WABA') ?? null;
    const numeros = activos
      .filter((a) => a.tipo === 'NUMERO')
      .map((a) => ({
        id: String(a.externoId),
        numero: (a.datos?.numero as string | null) ?? null,
        nombre: (a.nombre as string | null) ?? null,
        principal: !!a.datos?.principal,
        calidad: (a.datos?.calidad as string | null) ?? null,
        coexistencia: !!a.datos?.coexistencia,
        errorRegistro: (a.datos?.errorRegistro as string | null) ?? null,
      }));
    let otras: { nombre: string; estado: string }[] = [];
    let error: string | null = null;
    if (waba) {
      const r = await this.channels.interno('GET', `whatsapp/plantillas?corredoraId=${corredoraId}`);
      if (r.status === 200 && Array.isArray(r.json)) {
        const lista = r.json as J[];
        for (const p of catalogo) {
          const x = mejorVersion(p.nombre, lista as { nombre: string; estado: string }[]) as J | null;
          if (x) {
            p.estado = String(x.estado ?? 'PENDING');
            p.motivo = (x.motivoRechazo as string | null) ?? null;
            p.nombreMeta = String(x.nombre);
          }
        }
        otras = lista
          .filter((y) => !catalogo.some((p) => versionDe(String(y.nombre)).base === p.nombre))
          .map((y) => ({ nombre: String(y.nombre), estado: String(y.estado ?? '') }));
      } else error = String(r.json?.message ?? `Meta respondió ${r.status}.`);
    }
    return {
      ...base,
      conectado: wa.length > 0,
      waba: waba ? { id: String(waba.externoId), nombre: (waba.nombre as string | null) ?? null } : null,
      numeros,
      plantillas: catalogo,
      otras,
      error,
    };
  }

  /** el enlace que la corredora abre para conectar SU número (inicia sesión quien administra su negocio en Meta) */
  async enlace(correo: string, corredoraId: string) {
    this.exigirDisponible();
    const c = await this.db.corredora.findUnique({ where: { id: corredoraId }, select: { id: true } });
    if (!c) throw new BadRequestException('La corredora no existe.');
    const r = await this.channels.interno('POST', 'conexiones/iniciar', { corredoraId, tipo: 'WHATSAPP' });
    if (r.status !== 200 && r.status !== 201)
      throw new BadRequestException(String(r.json?.message ?? 'No se pudo crear el enlace de conexión.'));
    this.log.log(`${correo} generó un enlace de conexión de WhatsApp para ${corredoraId}`);
    return { url: String(r.json?.url ?? ''), expiraEn: (r.json?.expiraEn as string | null) ?? null };
  }

  async elegirNumero(correo: string, corredoraId: string, numeroId: string) {
    this.exigirDisponible();
    const r = await this.channels.interno('PUT', 'whatsapp/principal', { corredoraId, numeroId });
    if (r.status !== 200) throw new BadRequestException(String(r.json?.message ?? 'No se pudo elegir ese número.'));
    this.channels.olvidarEstado(corredoraId);
    this.log.warn(`${correo} eligió el número ${numeroId} de WhatsApp para ${corredoraId}`);
    return { ok: true };
  }

  /** todas las plantillas de la cuenta de WhatsApp de la corredora, con su texto, y las de Asset con sus versiones */
  async plantillas(corredoraId: string) {
    const e = await this.estado(corredoraId);
    if (!this.channels.configurado || !e.waba)
      return { ...e, propias: [] as J[], versiones: {} as Record<string, J[]> };
    const r = await this.channels.interno('GET', `whatsapp/plantillas?corredoraId=${corredoraId}`);
    const lista = (r.status === 200 && Array.isArray(r.json) ? r.json : []) as J[];
    const normal = (x: J) => {
      const comp = (Array.isArray(x.componentes) ? x.componentes : []) as J[];
      return {
        nombre: String(x.nombre),
        estado: String(x.estado ?? ''),
        idioma: String(x.idioma ?? ''),
        categoria: String(x.categoria ?? ''),
        cuerpo: String(comp.find((c) => c.type === 'BODY')?.text ?? ''),
        botones: ((comp.find((c) => c.type === 'BUTTONS')?.buttons ?? []) as J[]).map((b) => String(b.text ?? '')),
        motivo: (x.motivoRechazo as string | null) ?? null,
      };
    };
    const versiones: Record<string, J[]> = {};
    for (const p of PLANTILLAS)
      versiones[p.nombre] = lista
        .filter((x) => versionDe(String(x.nombre)).base === p.nombre)
        .map(normal)
        .sort((a, b) => versionDe(b.nombre).version - versionDe(a.nombre).version);
    const propias = lista
      .filter((x) => !PLANTILLAS.some((p) => versionDe(String(x.nombre)).base === p.nombre))
      .map(normal);
    return { ...e, propias, versiones };
  }

  /** una plantilla de Asset rechazada, pausada o desactivada se vuelve a enviar con una versión nueva del nombre (Meta no deja reusarlo) */
  async reenviar(correo: string, corredoraId: string, nombre: string) {
    this.exigirDisponible();
    const p = PLANTILLAS.find((x) => x.nombre === versionDe(nombre).base);
    if (!p) throw new BadRequestException('Esa no es una plantilla de Asset.');
    const r = await this.channels.interno('GET', `whatsapp/plantillas?corredoraId=${corredoraId}`);
    if (r.status !== 200 || !Array.isArray(r.json))
      throw new BadRequestException(String(r.json?.message ?? 'No se pudo leer la cuenta de WhatsApp.'));
    const lista = r.json as { nombre: string; estado: string }[];
    const actual = mejorVersion(p.nombre, lista);
    if (!actual) throw new BadRequestException('Todavía no se ha enviado: usa «Enviar a revisión».');
    if (['APPROVED', 'PENDING', 'IN_APPEAL'].includes(actual.estado))
      throw new BadRequestException(
        `Ya está ${actual.estado === 'APPROVED' ? 'aprobada' : 'en revisión'}: no hace falta reenviarla.`,
      );
    const mayor = Math.max(
      ...lista.map((x) => (versionDe(x.nombre).base === p.nombre ? versionDe(x.nombre).version : 0)),
    );
    const nuevo = nombreVersion(p.nombre, mayor + 1);
    const m = plantillaParaMeta(p, this.apiUrl, nuevo);
    const c = await this.channels.interno('POST', 'whatsapp/plantillas', {
      corredoraId,
      nombre: m.nombre,
      idioma: m.idioma,
      categoria: m.categoria,
      componentes: m.componentes,
    });
    if (c.status !== 200 && c.status !== 201)
      throw new BadRequestException(String(c.json?.message ?? `Meta respondió ${c.status}.`));
    this.channels.olvidarPlantillas(corredoraId);
    this.log.warn(`${correo} reenvió ${p.nombre} de ${corredoraId} como ${nuevo}`);
    return { nombre: nuevo, estado: String(c.json?.estado ?? 'PENDING') };
  }

  /** borra una plantilla de la cuenta (todos sus idiomas); Meta no deja volver a crear ese nombre por un tiempo */
  async borrar(correo: string, corredoraId: string, nombre: string) {
    this.exigirDisponible();
    const r = await this.channels.interno(
      'DELETE',
      `whatsapp/plantillas/${encodeURIComponent(nombre)}?corredoraId=${corredoraId}`,
    );
    if (r.status !== 200) throw new BadRequestException(String(r.json?.message ?? 'No se pudo borrar la plantilla.'));
    this.channels.olvidarPlantillas(corredoraId);
    this.log.warn(`${correo} borró la plantilla ${nombre} de ${corredoraId}`);
    return { ok: true };
  }

  /** una plantilla propia de la corredora (promociones, avisos…): se valida y se envía a revisión */
  async crearPropia(correo: string, b: z.infer<typeof propiaB>) {
    this.exigirDisponible();
    const e = await this.estado(b.corredoraId);
    if (!e.waba) throw new BadRequestException('Primero hay que conectar el WhatsApp de la corredora.');
    const error = validarPropia(b);
    if (error) throw new BadRequestException(error);
    const componentes = construirComponentes(
      {
        cuerpo: b.cuerpo.trim(),
        ejemplos: b.ejemplos.map((x) => x.trim()),
        botones: b.botones.map((t) => ({ tipo: 'QUICK_REPLY' as const, texto: t.trim() })),
      },
      this.apiUrl,
    );
    const c = await this.channels.interno('POST', 'whatsapp/plantillas', {
      corredoraId: b.corredoraId,
      nombre: b.nombre,
      idioma: 'es',
      categoria: b.categoria,
      componentes,
    });
    if (c.status !== 200 && c.status !== 201)
      throw new BadRequestException(String(c.json?.message ?? `Meta respondió ${c.status}.`));
    this.channels.olvidarPlantillas(b.corredoraId);
    this.log.warn(`${correo} creó la plantilla propia ${b.nombre} de ${b.corredoraId}`);
    return { nombre: b.nombre, estado: String(c.json?.estado ?? 'PENDING') };
  }

  /** envía a revisión de Meta las plantillas de Asset que aún no están en la cuenta de WhatsApp de la corredora */
  async enviarPlantillas(correo: string, corredoraId: string, nombres?: string[]) {
    this.exigirDisponible();
    const e = await this.estado(corredoraId);
    if (!e.waba) throw new BadRequestException('Primero hay que conectar el WhatsApp de la corredora.');
    const quiere = nombres?.length ? PLANTILLAS.filter((p) => nombres.includes(p.nombre)) : PLANTILLAS;
    if (!quiere.length) throw new BadRequestException('No hay plantillas que enviar.');
    const resultados: { nombre: string; ok: boolean; estado?: string; error?: string }[] = [];
    for (const p of quiere) {
      const ya = e.plantillas.find((x) => x.nombre === p.nombre);
      if (ya && ya.estado !== 'SIN_ENVIAR') {
        resultados.push({ nombre: p.nombre, ok: false, error: `Ya está en la cuenta (${ya.estado}).` });
        continue;
      }
      const m = plantillaParaMeta(p, this.apiUrl);
      const r = await this.channels.interno('POST', 'whatsapp/plantillas', {
        corredoraId,
        nombre: m.nombre,
        idioma: m.idioma,
        categoria: m.categoria,
        componentes: m.componentes,
      });
      if (r.status === 200 || r.status === 201)
        resultados.push({ nombre: p.nombre, ok: true, estado: String(r.json?.estado ?? 'PENDING') });
      else
        resultados.push({
          nombre: p.nombre,
          ok: false,
          error: String(r.json?.message ?? `Meta respondió ${r.status}.`),
        });
    }
    this.log.warn(
      `${correo} envió a revisión ${resultados.filter((x) => x.ok).length} de ${quiere.length} plantillas de ${corredoraId}`,
    );
    return { resultados };
  }
}

@Controller('soporte')
export class SoporteMetaController {
  constructor(
    private readonly soporte: SoporteService,
    private readonly s: SoporteMetaService,
  ) {}

  @Post('corredoras')
  async crear(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(crearB)) b: z.infer<typeof crearB>) {
    return this.s.crear(await this.soporte.exigir(u), b);
  }

  @Get('meta/whatsapp')
  async estado(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(corredoraQ)) q: z.infer<typeof corredoraQ>) {
    await this.soporte.exigir(u);
    return this.s.estado(q.corredoraId);
  }

  @Post('meta/whatsapp/enlace')
  async enlace(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(corredoraQ)) b: z.infer<typeof corredoraQ>) {
    return this.s.enlace(await this.soporte.exigir(u), b.corredoraId);
  }

  @Put('meta/whatsapp/numero')
  async numero(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(numeroB)) b: z.infer<typeof numeroB>) {
    return this.s.elegirNumero(await this.soporte.exigir(u), b.corredoraId, b.numeroId);
  }

  @Get('meta/whatsapp/plantillas')
  async todas(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(corredoraQ)) q: z.infer<typeof corredoraQ>) {
    await this.soporte.exigir(u);
    return this.s.plantillas(q.corredoraId);
  }

  @Post('meta/whatsapp/plantillas/reenviar')
  async reenviar(
    @UsuarioActual() u: UsuarioToken,
    @Body(new ZodPipe(nombrePlantillaB)) b: z.infer<typeof nombrePlantillaB>,
  ) {
    return this.s.reenviar(await this.soporte.exigir(u), b.corredoraId, b.nombre);
  }

  @Post('meta/whatsapp/plantillas/propia')
  async propia(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(propiaB)) b: z.infer<typeof propiaB>) {
    return this.s.crearPropia(await this.soporte.exigir(u), b);
  }

  @Delete('meta/whatsapp/plantillas')
  async borrar(
    @UsuarioActual() u: UsuarioToken,
    @Query(new ZodPipe(nombrePlantillaB)) q: z.infer<typeof nombrePlantillaB>,
  ) {
    return this.s.borrar(await this.soporte.exigir(u), q.corredoraId, q.nombre);
  }

  @Post('meta/whatsapp/plantillas')
  async plantillas(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(plantillasB)) b: z.infer<typeof plantillasB>) {
    return this.s.enviarPlantillas(await this.soporte.exigir(u), b.corredoraId, b.nombres);
  }
}
