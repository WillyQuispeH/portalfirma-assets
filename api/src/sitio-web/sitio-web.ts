// Sitio web de la corredora: la API que usa la web propia de cada corredora para mostrar sus propiedades.
//  · Llaves por corredora (registros › «sitio_web» › «config», colección que la API de registros no expone):
//      - pública  (pk_live_…): va en el navegador; solo se acepta desde los dominios autorizados.
//      - secreta  (sk_live_…): va en el servidor de la web; el navegador no puede usarla.
//    Se guarda solo el hash (SHA-256): la llave completa se muestra una vez, al crearla.
//  · Qué propiedades salen (por operación): las marcadas en el canal «Sitio web» (propiedades.portales.web[op].status =
//    publicada | en_feed) y, si la corredora activó «publicar todo», también todas las disponibles. Las pausadas o retiradas
//    del sitio no salen nunca. Tampoco las archivadas, vendidas, arrendadas ni retiradas de la operación.
//  · Administración (solo el administrador): GET/PUT /v1/sitio-web, POST /v1/sitio-web/llaves, DELETE /v1/sitio-web/llaves/:id
//  · Soporte (asset-admin): lo mismo en /v1/soporte/sitio-web con { corredoraId }
// Los endpoints públicos están en publico.ts.
import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  NotFoundException,
  Logger,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { Roles, UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { ZodPipe } from '../comun/zod.pipe';
import type { Env } from '../config/env';
import { SoporteService } from '../soporte/soporte';

const COLECCION = 'sitio_web';
const ID = 'config';
const MAX_LLAVES = 10;
/** cuánto dura en memoria la lista de propiedades visibles de una corredora (las webs piden mucho lo mismo) */
const CACHE_MS = 60_000;

export type TipoLlave = 'publica' | 'secreta';
interface Llave {
  id: string;
  nombre: string;
  tipo: TipoLlave;
  /** los primeros caracteres, para reconocerla en la lista */
  prefijo: string;
  hash: string;
  creada: string;
  creadaPor: string | null;
}
export interface ConfigWeb {
  publicarTodo: boolean;
  /** hosts autorizados para la llave pública: «micorredora.cl», «*.micorredora.cl», «localhost» */
  dominios: string[];
  llaves: Llave[];
  /** los hashes de las llaves, para encontrar la corredora de una llave con una sola consulta */
  hashes: string[];
}
/** quién llama a la API pública (lo deja el guardia de la llave en la petición) */
export interface ClienteWeb {
  corredoraId: string;
  llaveId: string;
  tipo: TipoLlave;
  config: ConfigWeb;
}

export const hashLlave = (llave: string) => createHash('sha256').update(llave).digest('hex');
const vacia = (): ConfigWeb => ({ publicarTodo: false, dominios: [], llaves: [], hashes: [] });

/** «https://www.MiCorredora.cl/propiedades» → «www.micorredora.cl»; «*.micorredora.cl» se mantiene; inválido → null */
export function normalizarDominio(d: string): string | null {
  let s = String(d ?? '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  const comodin = s.startsWith('*.');
  if (comodin) s = s.slice(2);
  s = s
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, '');
  if (
    s !== 'localhost' &&
    !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(s) &&
    !/^\d{1,3}(\.\d{1,3}){3}$/.test(s)
  )
    return null;
  return comodin ? `*.${s}` : s;
}

/** el Origin del navegador está entre los dominios autorizados (el puerto no cuenta) */
export function origenPermitido(origin: string | undefined, dominios: string[]) {
  if (!origin) return false;
  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }
  return dominios.some((d) => (d.startsWith('*.') ? host.endsWith(d.slice(1)) || host === d.slice(2) : host === d));
}

const configEsquema = z
  .object({
    publicarTodo: z.boolean().optional(),
    dominios: z.array(z.string().max(200)).max(20).optional(),
  })
  .strict();
const llaveEsquema = z
  .object({
    nombre: z.string().trim().min(1, 'Ponle un nombre a la llave').max(60),
    tipo: z.enum(['publica', 'secreta']),
  })
  .strict();

@Injectable()
export class SitioWebService {
  /** llave (hash) → cliente, por 60 s */
  private llaves = new Map<string, { en: number; cliente: ClienteWeb | null }>();
  /** corredora → propiedades visibles, por 60 s */
  private visibles = new Map<string, { en: number; lista: Promise<PropiedadWeb[]> }>();

  constructor(private readonly db: PrismaService) {}

  async config(corredoraId: string): Promise<ConfigWeb> {
    const r = await this.db.registro.findUnique({
      where: { corredoraId_coleccion_id: { corredoraId, coleccion: COLECCION, id: ID } },
    });
    return { ...vacia(), ...((r?.datos ?? {}) as Partial<ConfigWeb>) };
  }

  private async guardar(corredoraId: string, c: ConfigWeb) {
    c.hashes = c.llaves.map((l) => l.hash);
    const datos = c as unknown as Prisma.InputJsonValue;
    await this.db.registro.upsert({
      where: { corredoraId_coleccion_id: { corredoraId, coleccion: COLECCION, id: ID } },
      create: { corredoraId, coleccion: COLECCION, id: ID, datos },
      update: { datos, version: { increment: 1 }, eliminadoEn: null },
    });
    this.olvidar(corredoraId);
  }

  /** borra lo que está en memoria de la corredora (al cambiar la configuración o las llaves) */
  olvidar(corredoraId: string) {
    this.visibles.delete(corredoraId);
    for (const [k, v] of this.llaves) if (!v.cliente || v.cliente.corredoraId === corredoraId) this.llaves.delete(k);
  }

  /** la corredora de una llave (o null si no existe o fue eliminada) */
  async cliente(llave: string): Promise<ClienteWeb | null> {
    if (!/^(pk|sk)_live_[A-Za-z0-9_-]{30,60}$/.test(llave)) return null;
    const hash = hashLlave(llave);
    const c = this.llaves.get(hash);
    if (c && Date.now() - c.en < CACHE_MS) return c.cliente;
    const fila = await this.db.registro.findFirst({
      where: { coleccion: COLECCION, id: ID, eliminadoEn: null, datos: { path: ['hashes'], array_contains: [hash] } },
      select: { corredoraId: true, datos: true },
    });
    let cliente: ClienteWeb | null = null;
    if (fila) {
      const config = { ...vacia(), ...(fila.datos as Partial<ConfigWeb>) };
      const l = config.llaves.find((x) => x.hash === hash);
      if (l) cliente = { corredoraId: fila.corredoraId, llaveId: l.id, tipo: l.tipo, config };
    }
    if (this.llaves.size > 5000) this.llaves.clear();
    this.llaves.set(hash, { en: Date.now(), cliente });
    return cliente;
  }

  /** las propiedades que la corredora muestra en su web (en memoria 60 s) */
  propiedades(corredoraId: string, config: ConfigWeb): Promise<PropiedadWeb[]> {
    const c = this.visibles.get(corredoraId);
    if (c && Date.now() - c.en < CACHE_MS) return c.lista;
    const lista = this.leerPropiedades(corredoraId, config);
    this.visibles.set(corredoraId, { en: Date.now(), lista });
    lista.catch(() => this.visibles.delete(corredoraId));
    return lista;
  }

  private async leerPropiedades(corredoraId: string, config: ConfigWeb) {
    const filas = await this.db.propiedad.findMany({
      where: { corredoraId, eliminadoEn: null, archivada: false, OR: [{ venta: true }, { arriendo: true }] },
      include: {
        fotos: { orderBy: [{ destacada: 'desc' }, { orden: 'asc' }], select: { url: true } },
        captador: { select: { id: true, nombre: true, email: true, telefono: true, activo: true } },
      },
      orderBy: { creadoEn: 'desc' },
    });
    return filas
      .map((p) => ({ ...p, operacionesWeb: operacionesVisibles(p, config.publicarTodo) }))
      .filter((p) => p.operacionesWeb.length);
  }

  // ---------------------------------------------------------------- administración

  async estado(corredoraId: string, base: string) {
    const c = await this.config(corredoraId);
    const visibles = await this.leerPropiedades(corredoraId, c);
    return {
      publicarTodo: c.publicarTodo,
      dominios: c.dominios,
      llaves: c.llaves.map(({ id, nombre, tipo, prefijo, creada }) => ({ id, nombre, tipo, prefijo, creada })),
      propiedades: visibles.length,
      api: `${base}/publico`,
      documentacion: `${base}/publico/docs`,
    };
  }

  async ajustar(corredoraId: string, o: z.infer<typeof configEsquema>) {
    const c = await this.config(corredoraId);
    if (o.publicarTodo !== undefined) c.publicarTodo = o.publicarTodo;
    if (o.dominios) {
      const malos = o.dominios.filter((d) => d.trim() && !normalizarDominio(d));
      if (malos.length) throw new BadRequestException(`Dominio no válido: ${malos[0]}`);
      c.dominios = [...new Set(o.dominios.map(normalizarDominio).filter((d): d is string => !!d))];
    }
    await this.guardar(corredoraId, c);
  }

  async crearLlave(corredoraId: string, usuarioId: string, o: z.infer<typeof llaveEsquema>) {
    const c = await this.config(corredoraId);
    if (c.llaves.length >= MAX_LLAVES)
      throw new BadRequestException(`Máximo ${MAX_LLAVES} llaves: elimina una que no uses.`);
    const llave = `${o.tipo === 'publica' ? 'pk' : 'sk'}_live_${randomBytes(24).toString('base64url')}`;
    c.llaves.push({
      id: randomBytes(6).toString('hex'),
      nombre: o.nombre,
      tipo: o.tipo,
      prefijo: llave.slice(0, 12),
      hash: hashLlave(llave),
      creada: new Date().toISOString(),
      creadaPor: usuarioId,
    });
    await this.guardar(corredoraId, c);
    return llave;
  }

  async borrarLlave(corredoraId: string, id: string) {
    const c = await this.config(corredoraId);
    if (!c.llaves.some((l) => l.id === id)) throw new NotFoundException('Esa llave no existe.');
    c.llaves = c.llaves.filter((l) => l.id !== id);
    await this.guardar(corredoraId, c);
  }
}

// ---------------------------------------------------------------- qué se muestra

const FUERA = ['vendida', 'arrendada', 'no_disponible'];
const EN_WEB = ['publicada', 'en_feed'];
const QUITADA = ['pausada', 'retirada'];
type AvisoWeb = { status?: string; destacado?: boolean };

export type PropiedadWeb = Prisma.PropiedadGetPayload<{
  include: {
    fotos: { select: { url: true } };
    captador: { select: { id: true; nombre: true; email: true; telefono: true; activo: true } };
  };
}> & { operacionesWeb: ('venta' | 'arriendo')[] };

/** las operaciones de una propiedad que salen en la web. Exportada para probarla sin base de datos. */
export function operacionesVisibles(
  p: {
    venta: boolean;
    arriendo: boolean;
    estadoVenta: string | null;
    estadoArriendo: string | null;
    portales: unknown;
  },
  publicarTodo: boolean,
) {
  const web = (p.portales as Record<string, Record<string, AvisoWeb>> | null)?.web ?? {};
  return (['venta', 'arriendo'] as const).filter((op) => {
    if (!(op === 'venta' ? p.venta : p.arriendo)) return false;
    const estado = op === 'venta' ? p.estadoVenta : p.estadoArriendo;
    if (estado && FUERA.includes(estado)) return false;
    const s = web[op]?.status ?? '';
    if (QUITADA.includes(s)) return false;
    return EN_WEB.includes(s) || publicarTodo;
  });
}

/** la propiedad está destacada en la web (en alguna de sus operaciones visibles) */
export const destacadaWeb = (p: { portales: unknown; operacionesWeb: string[] }) => {
  const web = (p.portales as Record<string, Record<string, AvisoWeb>> | null)?.web ?? {};
  return p.operacionesWeb.some((op) => !!web[op]?.destacado);
};

// ---------------------------------------------------------------- administración (HTTP)

@Controller('sitio-web')
export class SitioWebController {
  private readonly base: string;
  constructor(
    private readonly svc: SitioWebService,
    config: ConfigService<Env, true>,
  ) {
    this.base = `${config.get('API_URL_PUBLICA', { infer: true })}/v1`;
  }

  /** GET /v1/sitio-web — configuración, llaves (sin la llave completa) y cuántas propiedades salen en la web */
  @Get()
  @Roles('ADMIN')
  estado(@UsuarioActual() u: UsuarioToken) {
    return this.svc.estado(u.corredoraId, this.base);
  }

  /** PUT /v1/sitio-web — { publicarTodo?, dominios? } */
  @Put()
  @Roles('ADMIN')
  async ajustar(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(configEsquema)) o: z.infer<typeof configEsquema>) {
    await this.svc.ajustar(u.corredoraId, o);
    return this.svc.estado(u.corredoraId, this.base);
  }

  /** POST /v1/sitio-web/llaves — { nombre, tipo } → la llave completa (se muestra solo esta vez) y el estado */
  @Post('llaves')
  @Roles('ADMIN')
  async crearLlave(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(llaveEsquema)) o: z.infer<typeof llaveEsquema>) {
    const llave = await this.svc.crearLlave(u.corredoraId, u.sub, o);
    return { llave, ...(await this.svc.estado(u.corredoraId, this.base)) };
  }

  /** DELETE /v1/sitio-web/llaves/:id — la llave deja de funcionar al instante */
  @Delete('llaves/:id')
  @Roles('ADMIN')
  async borrarLlave(@UsuarioActual() u: UsuarioToken, @Param('id') id: string) {
    await this.svc.borrarLlave(u.corredoraId, id);
    return this.svc.estado(u.corredoraId, this.base);
  }
}

// ---------------------------------------------------------------- soporte (asset-admin)

const corredoraQ = z.object({ corredoraId: z.string().uuid() });
const ajusteSoporte = configEsquema.safeExtend(corredoraQ.shape);
const llaveSoporte = llaveEsquema.safeExtend(corredoraQ.shape);

@Controller('soporte/sitio-web')
export class SoporteSitioWebController {
  private readonly log = new Logger('Soporte');
  private readonly base: string;
  constructor(
    private readonly svc: SitioWebService,
    private readonly soporte: SoporteService,
    config: ConfigService<Env, true>,
  ) {
    this.base = `${config.get('API_URL_PUBLICA', { infer: true })}/v1`;
  }

  /** GET /v1/soporte/sitio-web?corredoraId= */
  @Get()
  async estado(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(corredoraQ)) q: z.infer<typeof corredoraQ>) {
    await this.soporte.exigir(u);
    return this.svc.estado(q.corredoraId, this.base);
  }

  /** PUT /v1/soporte/sitio-web — { corredoraId, publicarTodo?, dominios? } */
  @Put()
  async ajustar(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(ajusteSoporte)) b: z.infer<typeof ajusteSoporte>) {
    const correo = await this.soporte.exigir(u);
    const { corredoraId, ...o } = b;
    this.log.log(`${correo} ajusta el sitio web de la corredora ${corredoraId}: ${JSON.stringify(o)}`);
    await this.svc.ajustar(corredoraId, o);
    return this.svc.estado(corredoraId, this.base);
  }

  /** POST /v1/soporte/sitio-web/llaves — { corredoraId, nombre, tipo } → la llave completa (solo esta vez) */
  @Post('llaves')
  async crearLlave(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(llaveSoporte)) b: z.infer<typeof llaveSoporte>) {
    const correo = await this.soporte.exigir(u);
    const { corredoraId, ...o } = b;
    this.log.log(`${correo} crea la llave ${o.tipo} «${o.nombre}» del sitio web de la corredora ${corredoraId}`);
    const llave = await this.svc.crearLlave(corredoraId, u.sub, o);
    return { llave, ...(await this.svc.estado(corredoraId, this.base)) };
  }

  /** DELETE /v1/soporte/sitio-web/llaves/:id?corredoraId= — revoca la llave */
  @Delete('llaves/:id')
  async borrarLlave(
    @UsuarioActual() u: UsuarioToken,
    @Param('id') id: string,
    @Query(new ZodPipe(corredoraQ)) q: z.infer<typeof corredoraQ>,
  ) {
    const correo = await this.soporte.exigir(u);
    this.log.log(`${correo} revoca la llave ${id} del sitio web de la corredora ${q.corredoraId}`);
    await this.svc.borrarLlave(q.corredoraId, id);
    return this.svc.estado(q.corredoraId, this.base);
  }
}
