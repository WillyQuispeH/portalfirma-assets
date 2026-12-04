// API pública para el sitio web de cada corredora: /v1/publico/… (documentación en /v1/publico/docs).
//  · Se entra con una llave de la corredora (sitio-web.ts) en la cabecera «X-Api-Key» (o «?key=» solo la pública).
//    La llave pública solo se acepta desde los dominios autorizados; la secreta, solo fuera del navegador.
//  · Solo lectura, salvo POST /contacto: el formulario «Me interesa» de la web crea un lead (canal «web») y le avisa por
//    WhatsApp al corredor que captó la propiedad.
//  · Nunca salen datos del propietario, notas internas, ROL, origen ni la ficha legal: solo lo que va en un aviso.
import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Logger,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UnauthorizedException,
  UseGuards,
  createParamDecorator,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { Publico } from '../auth/usuario-actual';
import { ZodPipe } from '../comun/zod.pipe';
import { normalizar } from '../comun/texto';
import type { Env } from '../config/env';
import { CAMPOS, type Campo } from '../propiedades/ficha-campos';
import { LeadsWaService } from '../whatsapp/leads-wa';
import { AvisoLeadService } from '../whatsapp/aviso-lead';
import { horaChile, telNorm } from '../whatsapp/comun';
import { SitioWebService, destacadaWeb, origenPermitido, type ClienteWeb, type PropiedadWeb } from './sitio-web';

// ---------------------------------------------------------------- la llave

type PeticionWeb = Request & { clienteWeb?: ClienteWeb };

@Injectable()
export class LlaveWebGuard implements CanActivate {
  constructor(private readonly svc: SitioWebService) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<PeticionWeb>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const cabecera = String(req.headers['x-api-key'] ?? '').trim();
    const enUrl = typeof req.query.key === 'string' ? req.query.key.trim() : '';
    const llave = cabecera || enUrl;
    if (!llave) throw new UnauthorizedException({ message: 'Falta la llave (cabecera X-Api-Key).', code: 'SIN_LLAVE' });
    if (!cabecera && !llave.startsWith('pk_'))
      throw new UnauthorizedException({
        message: 'La llave secreta va en la cabecera X-Api-Key, nunca en la dirección.',
        code: 'LLAVE_EN_URL',
      });
    const cliente = await this.svc.cliente(llave);
    if (!cliente) throw new UnauthorizedException({ message: 'Llave no válida o eliminada.', code: 'LLAVE_INVALIDA' });
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (cliente.tipo === 'secreta') {
      // en el navegador la llave secreta quedaría a la vista de cualquiera
      if (origin)
        throw new ForbiddenException({
          message: 'La llave secreta se usa desde el servidor de la web, no desde el navegador: usa la llave pública.',
          code: 'LLAVE_SECRETA_EN_NAVEGADOR',
        });
    } else {
      if (!cliente.config.dominios.length)
        throw new ForbiddenException({
          message:
            'La llave pública necesita al menos un dominio autorizado (Asset › Configuración › Integraciones › Sitio web).',
          code: 'SIN_DOMINIOS',
        });
      // sin Origin (curl, un servidor) se puede leer, pero el formulario de contacto exige venir del sitio autorizado
      if (origin || req.method !== 'GET') {
        if (!origenPermitido(origin, cliente.config.dominios))
          throw new ForbiddenException({
            message: `Este dominio no está autorizado para la llave (${origin ?? 'sin origen'}).`,
            code: 'DOMINIO_NO_AUTORIZADO',
          });
        res.setHeader('Access-Control-Allow-Origin', origin!);
      }
    }
    req.clienteWeb = cliente;
    return true;
  }
}

const Cliente = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<PeticionWeb>().clienteWeb as ClienteWeb,
);

// ---------------------------------------------------------------- lo que se muestra

const TIPO_NOMBRE: Record<string, string> = {
  casa: 'Casa',
  departamento: 'Departamento',
  oficina: 'Oficina',
  sitio: 'Sitio',
  local_comercial: 'Local comercial',
  industrial: 'Industrial',
  agricola: 'Agrícola',
  parcela: 'Parcela',
  estacionamiento: 'Estacionamiento',
  terreno_construccion: 'Terreno',
  bodega: 'Bodega',
};
/** la ficha que sale en la web: datos de portal y equipamiento (nunca propietario, legal ni visita) */
const NO_PUBLICAR = new Set(['horarioContacto', 'remate', 'letra', 'etapa']);
const CAMPOS_WEB: Campo[] = CAMPOS.filter(
  (c) => !c.plano && !c.per && (c.b === 'portal' || c.b === 'equip') && !NO_PUBLICAR.has(c.id),
);

const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const fotosHttps = (p: PropiedadWeb) => p.fotos.map((f) => f.url).filter((u) => /^https:\/\//.test(u));

function operaciones(p: PropiedadWeb) {
  return p.operacionesWeb.map((op) => {
    const precio = num(op === 'venta' ? p.precioVenta : p.precioArriendo);
    return {
      operacion: op,
      precio: precio && precio > 0 ? precio : null,
      moneda: precio && precio > 0 ? ((op === 'venta' ? p.monedaVenta : p.monedaArriendo) ?? 'UF') : null,
    };
  });
}

/** una propiedad en un listado. Exportada para probarla sin base de datos. */
export function resumenWeb(p: PropiedadWeb) {
  const fotos = fotosHttps(p);
  return {
    codigo: p.codigo,
    titulo: String(p.tituloPortal || p.titulo || '').trim(),
    tipo: p.tipo,
    tipoNombre: TIPO_NOMBRE[p.tipo] ?? p.tipo,
    operaciones: operaciones(p),
    gastosComunes: num(p.gastosComunes),
    direccion: p.direccion ?? null,
    unidad: p.unidad ?? null,
    comuna: p.comuna ?? null,
    region: p.region ?? null,
    ubicacion: p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null,
    dormitorios: p.dormitorios,
    banos: p.banos,
    estacionamientos: p.estacionamientos,
    bodegas: p.bodegas,
    superficieUtil: num(p.supUtil),
    superficieTotal: num(p.supTotal),
    amoblado: p.amoblado,
    destacada: destacadaWeb(p),
    portada: fotos[0] ?? null,
    cantidadFotos: fotos.length,
    corredorId: p.captador?.activo ? p.captador.id : null,
    actualizada: p.actualizadoEn.toISOString(),
  };
}

/** la ficha completa de una propiedad. Exportada para probarla sin base de datos. */
export function detalleWeb(p: PropiedadWeb, general: Contacto) {
  const ficha = (p.ficha ?? {}) as Record<string, unknown>;
  const caracteristicas = CAMPOS_WEB.flatMap((c) => {
    const v = ficha[c.id];
    if (v === null || v === undefined || v === '' || v === false) return [];
    if (c.k === 'num' && !(Number(v) > 0)) return [];
    return [
      {
        id: c.id,
        nombre: c.t,
        valor: c.k === 'bool' ? true : c.k === 'num' ? Number(v) : typeof v === 'string' ? v : JSON.stringify(v),
      },
    ];
  });
  return {
    ...resumenWeb(p),
    descripcion: p.descripcion ?? '',
    fotos: fotosHttps(p),
    caracteristicas,
    contacto: contactoDe(p, general),
  };
}

interface Contacto {
  nombre?: string;
  email?: string;
  whatsapp?: string;
  telefono?: string;
}
/** a quién escribir: el corredor que captó la propiedad o, si no hay, el contacto general de la corredora */
function contactoDe(p: PropiedadWeb, general: Contacto) {
  const k = p.captador?.activo ? p.captador : null;
  if (!k?.email)
    return {
      nombre: general.nombre ?? null,
      email: general.email ?? null,
      telefono: general.telefono || null,
      whatsapp: general.whatsapp || null,
    };
  const tel = k.telefono?.trim() || null;
  return {
    nombre: k.nombre,
    email: k.email,
    telefono: tel ?? general.telefono ?? null,
    whatsapp: tel ?? general.whatsapp ?? null,
  };
}

// ---------------------------------------------------------------- consultas

const lista = z
  .string()
  .transform((s) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  )
  .optional();
const entero = (min: number, max: number) => z.coerce.number().int().min(min).max(max).optional();
const decimal = z.coerce.number().min(0).optional();
const siNo = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1')
  .optional();

export const filtrosEsquema = z.object({
  operacion: z.enum(['venta', 'arriendo']).optional(),
  tipo: lista,
  comuna: lista,
  region: z.string().max(80).optional(),
  moneda: z.enum(['UF', 'CLP', 'USD']).optional(),
  precioMin: decimal,
  precioMax: decimal,
  dormitorios: entero(0, 50),
  banos: entero(0, 50),
  estacionamientos: entero(0, 50),
  superficieMin: decimal,
  superficieMax: decimal,
  amoblado: siNo,
  destacadas: siNo,
  corredor: z.string().uuid().optional(),
  q: z.string().max(100).optional(),
  orden: z.enum(['recientes', 'precio_asc', 'precio_desc', 'superficie_desc']).default('recientes'),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
  porPagina: z.coerce.number().int().min(1).max(50).default(20),
  key: z.string().optional(), // la llave pública puede venir en la dirección
});
export type Filtros = z.infer<typeof filtrosEsquema>;

/** el precio de la propiedad en la operación pedida (o la primera visible) */
function precioDe(p: PropiedadWeb, op?: 'venta' | 'arriendo') {
  return operaciones(p).find((o) => !op || o.operacion === op) ?? null;
}

/** filtra y ordena (en memoria: una corredora tiene a lo sumo unos miles). Exportada para probarla sin base de datos. */
export function filtrar(todas: PropiedadWeb[], f: Filtros) {
  const comunas = f.comuna?.map((c) => normalizar(c));
  const region = f.region ? normalizar(f.region) : null;
  const palabras = f.q ? normalizar(f.q).split(' ').filter(Boolean).slice(0, 8) : [];
  const conPrecio = f.precioMin != null || f.precioMax != null;
  if (conPrecio && !f.moneda)
    throw new BadRequestException('Para filtrar por precio indica la moneda (moneda=UF, CLP o USD).');
  const r = todas.filter((p) => {
    if (f.operacion && !p.operacionesWeb.includes(f.operacion)) return false;
    if (f.tipo?.length && !f.tipo.includes(p.tipo)) return false;
    if (comunas?.length && !comunas.includes(normalizar(p.comuna))) return false;
    if (region && normalizar(p.region) !== region) return false;
    if (f.dormitorios != null && (p.dormitorios ?? 0) < f.dormitorios) return false;
    if (f.banos != null && (p.banos ?? 0) < f.banos) return false;
    if (f.estacionamientos != null && (p.estacionamientos ?? 0) < f.estacionamientos) return false;
    const sup = num(p.supUtil) ?? num(p.supTotal);
    if (f.superficieMin != null && (sup ?? 0) < f.superficieMin) return false;
    if (f.superficieMax != null && (sup == null || sup > f.superficieMax)) return false;
    if (f.amoblado != null && p.amoblado !== f.amoblado) return false;
    if (f.destacadas && !destacadaWeb(p)) return false;
    if (f.corredor && !(p.captador?.activo && p.captador.id === f.corredor)) return false;
    if (palabras.length && !palabras.every((w) => p.busqueda.includes(w))) return false;
    if (conPrecio || f.moneda) {
      const pr = precioDe(p, f.operacion);
      if (!pr?.precio || pr.moneda !== f.moneda) return false;
      if (f.precioMin != null && pr.precio < f.precioMin) return false;
      if (f.precioMax != null && pr.precio > f.precioMax) return false;
    }
    return true;
  });
  const precio = (p: PropiedadWeb) => precioDe(p, f.operacion)?.precio ?? null;
  const orden: Record<string, (a: PropiedadWeb, b: PropiedadWeb) => number> = {
    recientes: (a, b) => b.creadoEn.getTime() - a.creadoEn.getTime(),
    // sin precio, al final
    precio_asc: (a, b) => (precio(a) ?? Infinity) - (precio(b) ?? Infinity),
    precio_desc: (a, b) => (precio(b) ?? -Infinity) - (precio(a) ?? -Infinity),
    superficie_desc: (a, b) => (num(b.supUtil) ?? num(b.supTotal) ?? -1) - (num(a.supUtil) ?? num(a.supTotal) ?? -1),
  };
  return r.sort(orden[f.orden]);
}

/** las parecidas: mismo tipo y operación; primero la misma comuna y el precio más cercano. Exportada para probarla. */
export function similares(todas: PropiedadWeb[], p: PropiedadWeb, n = 6) {
  const op = p.operacionesWeb[0];
  const base = precioDe(p, op);
  return todas
    .filter((x) => x.id !== p.id && x.tipo === p.tipo && x.operacionesWeb.includes(op))
    .map((x) => {
      const pr = precioDe(x, op);
      const dif =
        base?.precio && pr?.precio && pr.moneda === base.moneda ? Math.abs(pr.precio - base.precio) / base.precio : 1;
      return { x, puntos: (normalizar(x.comuna) === normalizar(p.comuna) ? 0 : 1) + Math.min(dif, 1) };
    })
    .sort((a, b) => a.puntos - b.puntos)
    .slice(0, n)
    .map((s) => s.x);
}

const contactoEsquema = z
  .object({
    nombre: z.string().trim().min(2, 'Falta el nombre').max(120),
    email: z.string().trim().email('Correo no válido').max(200).optional().or(z.literal('')),
    telefono: z.string().trim().max(30).optional().or(z.literal('')),
    mensaje: z.string().trim().max(2000).optional().or(z.literal('')),
    propiedad: z.string().trim().max(40).optional().or(z.literal('')),
    operacion: z.enum(['venta', 'arriendo']).optional(),
    /** la página desde donde escribió (se guarda en el lead) */
    pagina: z.string().trim().max(500).optional().or(z.literal('')),
    /** trampa para robots: el formulario la oculta y una persona la deja vacía */
    website: z.string().max(500).optional(),
  })
  .strict()
  .refine((o) => !!(o.email || telNorm(o.telefono)), { message: 'Indica un correo o un teléfono', path: ['email'] });
type ContactoWeb = z.infer<typeof contactoEsquema>;

// ---------------------------------------------------------------- el controlador

@Controller('publico')
@Publico()
@UseGuards(LlaveWebGuard)
@Throttle({ default: { limit: 600, ttl: 60_000 } })
export class PublicoWebController {
  private readonly log = new Logger('SitioWeb');
  private readonly base: string;

  constructor(
    private readonly svc: SitioWebService,
    private readonly db: PrismaService,
    private readonly leads: LeadsWaService,
    private readonly avisoLead: AvisoLeadService,
    config: ConfigService<Env, true>,
  ) {
    this.base = `${config.get('API_URL_PUBLICA', { infer: true })}/v1`;
  }

  private todas(c: ClienteWeb) {
    return this.svc.propiedades(c.corredoraId, c.config);
  }

  private async contactoGeneral(corredoraId: string): Promise<Contacto> {
    const r = await this.db.registro.findUnique({
      where: { corredoraId_coleccion_id: { corredoraId, coleccion: 'corredora_config', id: 'corredora' } },
    });
    return (r?.datos as { contacto?: Contacto } | null)?.contacto ?? {};
  }

  private async buscar(c: ClienteWeb, codigo: string) {
    const p = (await this.todas(c)).find((x) => x.codigo.toLowerCase() === codigo.trim().toLowerCase());
    if (!p)
      throw new NotFoundException({
        message: 'La propiedad no existe o no está publicada en el sitio.',
        code: 'NO_ENCONTRADA',
      });
    return p;
  }

  /** GET /v1/publico/propiedades — listado con filtros, orden y páginas */
  @Get('propiedades')
  async listar(@Cliente() c: ClienteWeb, @Query(new ZodPipe(filtrosEsquema)) f: Filtros) {
    const r = filtrar(await this.todas(c), f);
    const desde = (f.pagina - 1) * f.porPagina;
    return {
      datos: r.slice(desde, desde + f.porPagina).map(resumenWeb),
      pagina: f.pagina,
      porPagina: f.porPagina,
      total: r.length,
      paginas: Math.ceil(r.length / f.porPagina),
    };
  }

  /** GET /v1/publico/propiedades/:codigo — la ficha completa */
  @Get('propiedades/:codigo')
  async detalle(@Cliente() c: ClienteWeb, @Param('codigo') codigo: string) {
    return detalleWeb(await this.buscar(c, codigo), await this.contactoGeneral(c.corredoraId));
  }

  /** GET /v1/publico/propiedades/:codigo/similares — hasta 6 parecidas */
  @Get('propiedades/:codigo/similares')
  async parecidas(@Cliente() c: ClienteWeb, @Param('codigo') codigo: string) {
    const p = await this.buscar(c, codigo);
    return { datos: similares(await this.todas(c), p).map(resumenWeb) };
  }

  /** GET /v1/publico/destacadas — para la portada: las destacadas o, si no hay, las más recientes (hasta 12) */
  @Get('destacadas')
  async destacadas(@Cliente() c: ClienteWeb, @Query('cantidad') cantidad?: string) {
    const n = Math.min(Math.max(Number(cantidad) || 6, 1), 12);
    const todas = await this.todas(c);
    const dest = todas.filter(destacadaWeb);
    return { datos: (dest.length ? dest : todas).slice(0, n).map(resumenWeb) };
  }

  /** GET /v1/publico/filtros — opciones para armar el buscador, con cuántas propiedades tiene cada una */
  @Get('filtros')
  async filtros(@Cliente() c: ClienteWeb) {
    const todas = await this.todas(c);
    const contar = (claves: string[]) => {
      const m = new Map<string, number>();
      for (const k of claves) if (k) m.set(k, (m.get(k) ?? 0) + 1);
      return m;
    };
    const comunas = new Map<string, { comuna: string; region: string | null; cantidad: number }>();
    for (const p of todas) {
      if (!p.comuna) continue;
      const k = normalizar(p.comuna);
      const x = comunas.get(k) ?? { comuna: p.comuna, region: p.region ?? null, cantidad: 0 };
      x.cantidad++;
      comunas.set(k, x);
    }
    const precios: Record<string, Record<string, { min: number; max: number }>> = {};
    for (const p of todas)
      for (const o of operaciones(p)) {
        if (!o.precio || !o.moneda) continue;
        const r = ((precios[o.operacion] ??= {})[o.moneda] ??= { min: o.precio, max: o.precio });
        r.min = Math.min(r.min, o.precio);
        r.max = Math.max(r.max, o.precio);
      }
    return {
      total: todas.length,
      operaciones: [...contar(todas.flatMap((p) => p.operacionesWeb))].map(([operacion, cantidad]) => ({
        operacion,
        cantidad,
      })),
      tipos: [...contar(todas.map((p) => p.tipo))].map(([tipo, cantidad]) => ({
        tipo,
        nombre: TIPO_NOMBRE[tipo] ?? tipo,
        cantidad,
      })),
      comunas: [...comunas.values()].sort((a, b) => a.comuna.localeCompare(b.comuna, 'es')),
      regiones: [...contar(todas.map((p) => p.region ?? ''))].map(([region, cantidad]) => ({ region, cantidad })),
      precios,
      dormitoriosMax: Math.max(0, ...todas.map((p) => p.dormitorios ?? 0)),
      banosMax: Math.max(0, ...todas.map((p) => p.banos ?? 0)),
    };
  }

  /** GET /v1/publico/corredora — nombre, logo y contacto general */
  @Get('corredora')
  async corredora(@Cliente() c: ClienteWeb) {
    const [co, doc, contacto, todas] = await Promise.all([
      this.db.corredora.findUnique({ where: { id: c.corredoraId }, select: { nombre: true } }),
      this.db.registro.findUnique({
        where: {
          corredoraId_coleccion_id: { corredoraId: c.corredoraId, coleccion: 'corredora_config', id: 'documentos' },
        },
      }),
      this.contactoGeneral(c.corredoraId),
      this.todas(c),
    ]);
    const d = (doc?.datos ?? {}) as { nombreFantasia?: string; logo?: string };
    return {
      nombre: d.nombreFantasia?.trim() || co?.nombre || '',
      logo: d.logo?.startsWith('data:image/') ? `${this.base}/publico/logo/${c.corredoraId}` : null,
      contacto: {
        nombre: contacto.nombre || null,
        email: contacto.email || null,
        telefono: contacto.telefono || null,
        whatsapp: contacto.whatsapp || null,
      },
      propiedades: todas.length,
    };
  }

  /** GET /v1/publico/corredores — los corredores con propiedades en el sitio */
  @Get('corredores')
  async corredores(@Cliente() c: ClienteWeb) {
    const m = new Map<
      string,
      { id: string; nombre: string; email: string; telefono: string | null; propiedades: number }
    >();
    for (const p of await this.todas(c)) {
      const k = p.captador;
      if (!k?.activo) continue;
      const x = m.get(k.id) ?? {
        id: k.id,
        nombre: k.nombre,
        email: k.email,
        telefono: k.telefono ?? null,
        propiedades: 0,
      };
      x.propiedades++;
      m.set(k.id, x);
    }
    return { datos: [...m.values()].sort((a, b) => b.propiedades - a.propiedades) };
  }

  /** POST /v1/publico/contacto — el formulario «Me interesa»: crea (o suma a) un lead del canal «web» */
  @Post('contacto')
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async contacto(@Cliente() c: ClienteWeb, @Body(new ZodPipe(contactoEsquema)) o: ContactoWeb) {
    if (o.website) return { ok: true }; // un robot llenó la trampa: se responde igual, sin crear nada
    const p = o.propiedad ? await this.buscar(c, o.propiedad) : null;
    const op = o.operacion && p?.operacionesWeb.includes(o.operacion) ? o.operacion : p?.operacionesWeb[0];
    const ahora = new Date().toISOString();
    const telefono = o.telefono || '';
    const email = (o.email || '').toLowerCase();
    const historial = {
      fecha: ahora,
      texto: `Escribió desde el sitio web${p ? ` por ${p.codigo}` : ''}`,
      tipo: 'canal',
    };
    const t = telNorm(telefono);
    let lead = await this.db.lead.findFirst({
      where: {
        corredoraId: c.corredoraId,
        eliminadoEn: null,
        OR: [...(t ? [{ telefonoNorm: t }] : []), ...(email ? [{ email }] : [])],
      },
      orderBy: { creadoEn: 'asc' },
    });
    const corredorId = p?.captador?.activo ? p.captador.id : null;
    const nuevo = !lead;
    if (!lead) {
      lead = await this.leads.crear(c.corredoraId, {
        nombre: o.nombre,
        telefono,
        email,
        origen: 'web',
        corredorId,
        datos: {
          chatCon: o.nombre,
          historial: [historial],
          propiedades: p ? [p.id] : [],
          busqueda: p ? { operacion: op, tipo: p.tipo, comunas: p.comuna ? [p.comuna] : [] } : {},
          ...(o.pagina ? { links: [o.pagina] } : {}),
        },
      });
    } else {
      lead =
        (await this.leads.cambiar(lead.id, (d) => {
          const arr = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
          d.historial = [...arr(d.historial), historial].slice(-200);
          if (p && !arr(d.propiedades).includes(p.id)) d.propiedades = [...arr(d.propiedades), p.id];
          if (!d.email && email) d.email = email;
          if (!d.telefono && telefono) d.telefono = telefono;
          if (o.pagina) d.links = [...new Set([...arr(d.links), o.pagina])].slice(0, 40);
          d.actualizado = ahora;
          return { datos: d };
        })) ?? lead;
    }
    const texto = [
      `🌐 Formulario del sitio web${p ? ` · ${p.codigo} ${String(p.tituloPortal || p.titulo || '')}`.trimEnd() : ''}`,
      o.mensaje || '',
      [email && `Correo: ${email}`, telefono && `Teléfono: ${telefono}`].filter(Boolean).join(' · '),
    ]
      .filter(Boolean)
      .join('\n');
    await this.leads.anotar(lead, [
      {
        // el mismo envío dos veces (doble clic) no se duplica
        k:
          'web:' +
          createHash('sha256')
            .update(`${lead.id}|${texto}|${ahora.slice(0, 15)}`)
            .digest('hex')
            .slice(0, 24),
        fecha: horaChile(),
        de: 'cliente',
        autor: o.nombre,
        texto,
        datos: { canal: 'web', propiedad: p?.codigo ?? null, pagina: o.pagina || null },
      },
    ]);
    // al corredor que captó la propiedad le llega por WhatsApp (o queda en sus avisos de la app)
    if (nuevo && corredorId)
      void this.avisoLead.asignado(lead, corredorId, null).catch((e) => this.log.warn(String(e)));
    return { ok: true };
  }
}

// ---------------------------------------------------------------- logo (sin llave: va en <img>)

@Controller('publico')
export class LogoWebController {
  constructor(private readonly db: PrismaService) {}

  /** GET /v1/publico/logo/:corredoraId — el logo de la corredora (el mismo de sus documentos) */
  @Get('logo/:corredoraId')
  @Publico()
  async logo(@Param('corredoraId') id: string, @Res() res: Response) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException();
    const r = await this.db.registro.findUnique({
      where: { corredoraId_coleccion_id: { corredoraId: id, coleccion: 'corredora_config', id: 'documentos' } },
    });
    const m = /^data:(image\/(?:png|jpe?g|webp|svg\+xml));base64,(.+)$/.exec(
      String((r?.datos as { logo?: string } | null)?.logo ?? ''),
    );
    if (!m) throw new NotFoundException();
    res.setHeader('Content-Type', m[1]);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (m[1] === 'image/svg+xml')
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.send(Buffer.from(m[2], 'base64'));
  }
}
