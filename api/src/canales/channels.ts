// asset-channels desde la API: las integraciones propias con Meta (WhatsApp, Facebook, Instagram) viven en ese servicio
// (../asset-channels). La API es la única que lo llama (clave interna) y siempre le dice de qué corredora es el pedido.
//  · GET    /v1/canales-meta              ¿está disponible? + conexiones y cuentas de la corredora (sin tokens);
//  · POST   /v1/canales-meta/iniciar      { tipo: FACEBOOK | WHATSAPP } → { url } que la app abre en el navegador (solo ADMIN);
//  · DELETE /v1/canales-meta/:id          desconectar (solo ADMIN);
//  · POST   /v1/canales-meta/leads/traer  trae de Meta los leads de los formularios de las páginas conectadas;
//  · POST   /v1/canales/eventos           (público, firmado) asset-channels entrega mensajes, leads y cambios de conexión.
// Los eventos se guardan una sola vez (eventos_canales, por el id del evento): channels reintenta hasta recibir 2xx.
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Logger,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import type { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { IsIn } from 'class-validator';
import type { Env } from '../config/env';
import { Publico, UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { PrismaService } from '../prisma/prisma.service';
import { ProcesarCanalesService } from './procesar';
import { ClienteCanales } from './cliente-canales';
import { WechatiaService } from '../whatsapp/wechatia';

/** misma verificación que asset-channels (src/comun/firmas.ts): «t=<seg>,v1=<hex de HMAC(t.cuerpo)>», hasta 5 minutos */
export function eventoChannelsValido(
  cuerpo: Buffer,
  cabecera: string | undefined,
  secreto: string,
  ahora = Date.now(),
) {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(cabecera ?? '');
  if (!m || !secreto) return false;
  if (Math.abs(ahora / 1000 - Number(m[1])) > 300) return false;
  const esperado = Buffer.from(createHmac('sha256', secreto).update(`${m[1]}.`).update(cuerpo).digest('hex'));
  const dado = Buffer.from(m[2]);
  return esperado.length === dado.length && timingSafeEqual(esperado, dado);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface EventoChannels {
  id: string;
  corredoraId: string;
  tipo: string;
  datos: Record<string, unknown>;
  creadoEn?: string;
}

@Injectable()
export class ChannelsService implements OnModuleInit {
  private readonly log = new Logger('Channels');
  private readonly url?: string;
  private readonly clave?: string;
  private readonly secreto?: string;

  constructor(
    private readonly db: PrismaService,
    private readonly procesar: ProcesarCanalesService,
    private readonly wa: WechatiaService,
    config: ConfigService<Env, true>,
  ) {
    this.url = config.get('CHANNELS_URL', { infer: true });
    this.clave = config.get('CHANNELS_CLAVE_INTERNA', { infer: true });
    this.secreto = config.get('CHANNELS_EVENTOS_SECRETO', { infer: true });
  }

  get configurado() {
    return !!(this.url && this.clave);
  }

  /**
   * Las corredoras en «Meta propio» envían por aquí: WechatiaService.cliente() entrega un ClienteCanales en vez del de
   * wechatia (que no se toca para las demás corredoras), y su estado de WhatsApp sale de las conexiones de Meta.
   */
  onModuleInit() {
    this.wa.clienteCanales = (corredoraId) =>
      Promise.resolve(
        this.configurado
          ? new ClienteCanales(corredoraId, this.db, (m, r, c) => this.interno(m, r, c), (id) => this.plantillasDe(id))
          : null,
      );
    this.wa.estadoCanales = (corredoraId) => this.estadoWhatsapp(corredoraId);
  }

  /** llamada interna a channels que devuelve el estado y el JSON tal cual (para traducir sus errores al enviar) */
  async interno(metodo: string, ruta: string, cuerpo?: unknown): Promise<{ status: number; json: Record<string, any> | null }> {
    if (!this.configurado) return { status: 503, json: { message: 'Las integraciones con Meta no están activas en este servidor.' } };
    try {
      const r = await fetch(`${this.url}/v1/interno/${ruta}`, {
        method: metodo,
        headers: { Authorization: `Bearer ${this.clave}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
        signal: AbortSignal.timeout(30_000),
      });
      return { status: r.status, json: (await r.json().catch(() => null)) as Record<string, any> | null };
    } catch {
      return { status: 503, json: { message: 'El servicio de integraciones con Meta no responde. Inténtalo en unos minutos.' } };
    }
  }

  private readonly cachePlantillas = new Map<string, { hasta: number; lista: { nombre: string; estado: string }[] }>();
  /** las plantillas de la cuenta de la corredora (nombre y estado), 5 min en memoria: se consulta al enviar cada plantilla de Asset */
  async plantillasDe(corredoraId: string): Promise<{ nombre: string; estado: string }[] | null> {
    const c = this.cachePlantillas.get(corredoraId);
    if (c && c.hasta > Date.now()) return c.lista;
    const r = await this.interno('GET', `whatsapp/plantillas?corredoraId=${corredoraId}`);
    if (r.status !== 200 || !Array.isArray(r.json)) return null;
    const lista = (r.json as { nombre: string; estado: string }[]).map((x) => ({ nombre: x.nombre, estado: x.estado }));
    this.cachePlantillas.set(corredoraId, { hasta: Date.now() + 5 * 60_000, lista });
    return lista;
  }
  /** que la próxima lectura de plantillas sea fresca (tras crear, reenviar o borrar una) */
  olvidarPlantillas(corredoraId: string) {
    this.cachePlantillas.delete(corredoraId);
  }

  /** que el próximo estado de WhatsApp se lea de nuevo (p. ej. tras elegir otro número principal) */
  olvidarEstado(corredoraId: string) {
    this.cacheWa.delete(corredoraId);
  }

  private readonly cacheWa = new Map<string, { hasta: number; v: { conectado: boolean; numero: string | null } }>();
  /** ¿la corredora tiene un WhatsApp conectado por Meta? y su número principal (30 s en memoria: se pregunta seguido) */
  async estadoWhatsapp(corredoraId: string) {
    const c = this.cacheWa.get(corredoraId);
    if (c && c.hasta > Date.now()) return c.v;
    let v = { conectado: false, numero: null as string | null };
    if (this.configurado) {
      const r = await this.interno('GET', `conexiones?corredoraId=${corredoraId}`);
      if (r.status === 200 && Array.isArray(r.json)) {
        type Con = { tipo: string; estado: string; activos?: { tipo: string; datos?: { numero?: string | null; principal?: boolean } }[] };
        const wa = (r.json as unknown as Con[]).filter((x) => x.tipo === 'WHATSAPP' && x.estado === 'ACTIVA');
        const numeros = wa.flatMap((x) => (x.activos ?? []).filter((a) => a.tipo === 'NUMERO'));
        const principal = numeros.find((n) => n.datos?.principal) ?? numeros[0];
        v = { conectado: wa.length > 0, numero: principal?.datos?.numero ?? null };
      }
    }
    this.cacheWa.set(corredoraId, { hasta: Date.now() + 30_000, v });
    return v;
  }

  private async pedir<T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
    if (!this.configurado)
      throw new ServiceUnavailableException('Las integraciones con Meta no están activas en este servidor.');
    let r: Response;
    try {
      r = await fetch(`${this.url}/v1/interno/${ruta}`, {
        method: metodo,
        headers: { Authorization: `Bearer ${this.clave}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new ServiceUnavailableException(
        'El servicio de integraciones con Meta no responde. Inténtalo en unos minutos.',
      );
    }
    const json = (await r.json().catch(() => null)) as { message?: string } | null;
    if (!r.ok) {
      if (r.status === 404) throw new BadRequestException(json?.message ?? 'No existe');
      throw new ServiceUnavailableException(json?.message ?? `Integraciones con Meta respondió ${r.status}`);
    }
    return json as T;
  }

  async ver(u: UsuarioToken) {
    // quién maneja los mensajes de la corredora (lo cambia soporte): define qué botones muestra el escritorio
    const proveedor = (await this.db.corredora.findUnique({ where: { id: u.corredoraId }, select: { mensajeria: true } }))
      ?.mensajeria ?? 'WECHATIA';
    if (proveedor !== 'CANALES' || !this.configurado)
      return { proveedor, disponible: false, facebook: false, whatsapp: false, conexiones: [] };
    const [estado, conexiones] = await Promise.all([
      this.pedir<{ facebook: boolean; whatsapp: boolean }>('GET', 'estado'),
      this.pedir<unknown[]>('GET', `conexiones?corredoraId=${u.corredoraId}`),
    ]);
    return {
      proveedor,
      disponible: estado.facebook || estado.whatsapp,
      facebook: estado.facebook,
      whatsapp: estado.whatsapp,
      puedeConectar: u.rol === 'ADMIN',
      conexiones,
    };
  }

  iniciar(u: UsuarioToken, tipo: 'FACEBOOK' | 'WHATSAPP') {
    if (u.rol !== 'ADMIN')
      throw new ForbiddenException('Las cuentas de Meta las conecta el administrador de la corredora.');
    return this.pedir<{ url: string; expiraEn: string }>('POST', 'conexiones/iniciar', {
      corredoraId: u.corredoraId,
      usuarioId: u.sub,
      tipo,
    });
  }

  desconectar(u: UsuarioToken, id: string) {
    if (u.rol !== 'ADMIN')
      throw new ForbiddenException('Las cuentas de Meta las desconecta el administrador de la corredora.');
    return this.pedir<{ ok: boolean }>('DELETE', `conexiones/${id}?corredoraId=${u.corredoraId}`);
  }

  /** lee de Meta los leads de los formularios de la corredora; llegan a Leads por el mismo camino que el aviso */
  traerLeads(u: UsuarioToken) {
    return this.pedir<{ paginas: number; formularios: number; leads: number; errores: string[] }>('POST', 'leads/traer', {
      corredoraId: u.corredoraId,
    });
  }

  /** evento firmado de asset-channels: se verifica, se guarda una sola vez y se responde 200 (aunque sea repetido) */
  async recibirEvento(crudo: unknown, firma: string | undefined) {
    if (!this.secreto || !Buffer.isBuffer(crudo) || !eventoChannelsValido(crudo, firma, this.secreto))
      throw new UnauthorizedException();
    let ev: EventoChannels;
    try {
      ev = JSON.parse(crudo.toString('utf8')) as EventoChannels;
    } catch {
      throw new BadRequestException();
    }
    if (!UUID.test(ev.id ?? '') || !UUID.test(ev.corredoraId ?? '') || typeof ev.tipo !== 'string')
      throw new BadRequestException();
    const r = await this.db.eventoCanal.createMany({
      data: [
        {
          id: ev.id,
          corredoraId: ev.corredoraId,
          tipo: ev.tipo.slice(0, 60),
          datos: (ev.datos ?? {}) as Prisma.InputJsonValue,
          creadoEn: ev.creadoEn ? new Date(ev.creadoEn) : new Date(),
        },
      ],
      skipDuplicates: true,
    });
    if (r.count) {
      this.log.log(`evento ${ev.tipo} de la corredora ${ev.corredoraId}`);
      // se lleva a Leads de inmediato (sin esperar la vuelta de cada 3 s)
      setImmediate(() => void this.procesar.vuelta());
    }
    return { ok: true, nuevo: r.count > 0 };
  }
}

class IniciarDto {
  @IsIn(['FACEBOOK', 'WHATSAPP']) tipo!: 'FACEBOOK' | 'WHATSAPP';
}

@Controller('canales-meta')
export class CanalesMetaController {
  constructor(private readonly s: ChannelsService) {}

  @Get()
  ver(@UsuarioActual() u: UsuarioToken) {
    return this.s.ver(u);
  }

  @Post('iniciar')
  iniciar(@UsuarioActual() u: UsuarioToken, @Body() b: IniciarDto) {
    return this.s.iniciar(u, b.tipo);
  }

  @Post('leads/traer')
  @HttpCode(200)
  traerLeads(@UsuarioActual() u: UsuarioToken) {
    return this.s.traerLeads(u);
  }

  @Delete(':id')
  desconectar(@UsuarioActual() u: UsuarioToken, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.desconectar(u, id);
  }
}

@Controller('canales/eventos')
export class CanalesEventosController {
  constructor(private readonly s: ChannelsService) {}

  // firmado por asset-channels (HMAC): no lleva sesión ni el límite por IP (manda lotes de eventos)
  @Publico()
  @SkipThrottle()
  @Post()
  @HttpCode(200)
  recibir(@Req() req: Request) {
    return this.s.recibirEvento(req.body, req.header('x-asset-channels-firma'));
  }
}
