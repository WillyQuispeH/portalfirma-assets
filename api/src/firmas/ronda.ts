// Revisión de firmas en el servidor: cada FIRMAS_CADA_SEG (5 min) consulta en Portalfirma, con la sesión de cada
// corredora, el estado de lo que está en firma, y deja el resultado en la base para todos (antes lo hacía solo el
// equipo de quien envió, y solo mientras estaba abierto).
//  · Sin pedir el detalle de cada operación: una pasada por POST /document/getAll (por etapa, de a 100) trae el estado y los
//    firmantes de todas (PortalfirmaApiService.estadosDeOperaciones).
//  · Además Portalfirma avisa los cambios (callbackUrl de sendToSign → POST /v1/portalfirma/eventos/<token>): cada evento
//    adelanta la revisión de esa corredora.
//  · Documentos en firma (tabla firmas): estado, firmantes (quién firmó), legalizado. Si algo cambió, queda en el
//    historial de sus propiedades y se avisa a quien lo envió (tabla avisos: la app lo muestra y se lo dice por WhatsApp).
//  · Firmas ligadas a etapas de negocios (negocios.datos.firmas[etapa]): avance, y al quedar firmada, aviso al corredor
//    a cargo y el servidor mueve el negocio a la siguiente etapa (o lo cierra ganado si era la última), con la app abierta o cerrada.
//  · Cada documento se revisa a lo más cada 4 min. Los cambios se guardan con `version`: si la app cambió el documento
//    entremedio, se deja para la próxima vuelta (y el aviso sale una sola vez, con el cambio que sí se guardó).
//  · POST /v1/firmas/revisar: «revisar ahora» (cualquier usuario, para su corredora; lo de hace menos de 30 s no se repite).
/* eslint-disable @typescript-eslint/no-unsafe-assignment --
   el detalle de Portalfirma es JSON sin tipo (Detalle) y se lee campo a campo */
import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  NotFoundException,
  Param,
  Injectable,
  Logger,
  Post,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModuleRef } from '@nestjs/core';
import type { Firma, Negocio, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Publico, UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { ActividadService } from '../comun/actividad.service';
import { AvisosService, type NuevoAviso } from '../avisos/avisos';
import { AvisoFirmaService } from '../whatsapp/aviso-firma';
import { PortalfirmaService } from '../conexiones/portalfirma';
import { PortalfirmaApiService } from '../conexiones/portalfirma-api';
import { GoogleService } from '../conexiones/google';
import { tipoDeDocumento } from '../documentos/drive';
import type { Env } from '../config/env';
import { igualJson } from '../comun/asignados';

const CADA_DOC_MS = 4 * 60_000;
const MAX_POR_VUELTA = 500;
const FINALES = ['firmado', 'anulado', 'rechazado'];

interface Firmante {
  nombre?: string;
  rut?: string;
  rol?: string;
  calidad?: string | null;
  email?: string;
  telefono?: string;
  firmo?: boolean;
  [k: string]: unknown;
}
interface FirmaNegocio {
  operacion?: number | string;
  estado?: string;
  firmados?: number;
  total?: number;
  revisado?: string;
  firmado?: string;
  error?: string | null;
  avanzar?: boolean;
  [k: string]: unknown;
}

type Detalle = Record<string, any>;

const rutLimpio = (r?: string | null) => (r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();
/** 12.345.678-9, como la app */
const fmtRut = (r: string) => {
  const c = rutLimpio(r);
  return c.length < 2 ? r : c.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + c.slice(-1);
};

/** detalle de Portalfirma → estado normalizado (lo mismo que hacía la app en firmas.js › leerDetalle) */
export function leerDetalle(d: Detalle, previos: Firmante[] = []) {
  const sig = ((d?.signatories as Detalle[]) || []).map((s) => ({
    nombre: [s.name, s.paternalLastName, s.maternalLastName].filter(Boolean).join(' ') || s.fullName || '',
    rut: String(s.rut || ''),
    email: String(s.email || ''),
    telefono: String(s.phone || ''),
    firmo: !!s.signed,
    calidad: (s.alias as string) || null,
  }));
  const firmados = sig.filter((s) => s.firmo).length;
  const legalizado = !!(
    d?.legalized ||
    (d?.protocolizationNumber && d.protocolizationNumber !== 'none' && d?.status === 'finalized')
  );
  const estado =
    d?.status === 'unPayed'
      ? 'pendiente_pago'
      : (sig.length && firmados === sig.length) || d?.status === 'finalized'
        ? 'firmado'
        : /cancel|anul|reject|rechaz/i.test(String(d?.status))
          ? 'anulado'
          : 'en_firma';
  // calidades: las que mandó Asset (por RUT) si Portalfirma no las informa
  for (const s of sig)
    if (!s.calidad)
      s.calidad =
        previos.find((x) => x.rut && rutLimpio(x.rut) === rutLimpio(s.rut))?.calidad ||
        previos.find((x) => x.rut && rutLimpio(x.rut) === rutLimpio(s.rut))?.rol ||
        null;
  return { estado, firmados, total: sig.length, firmantes: sig, legalizado, finalizado: d?.status === 'finalized' };
}

@Injectable()
export class FirmasRondaService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('RevisionFirmas');
  private reloj: NodeJS.Timeout | null = null;
  private readonly cadaMs: number;
  /** corredoras en revisión ahora (en este proceso) */
  private readonly enCurso = new Map<string, Promise<{ revisadas: number; cambios: string[] }>>();

  constructor(
    private readonly db: PrismaService,
    private readonly pf: PortalfirmaService,
    private readonly api: PortalfirmaApiService,
    private readonly actividad: ActividadService,
    private readonly avisos: AvisosService,
    private readonly avisoFirma: AvisoFirmaService,
    private readonly google: GoogleService,
    private readonly modulo: ModuleRef,
    config: ConfigService<Env, true>,
  ) {
    this.cadaMs = config.get('FIRMAS_CADA_SEG', { infer: true }) * 1000;
  }

  onModuleInit() {
    if (this.cadaMs <= 0) return;
    this.reloj = setInterval(() => void this.ronda(), this.cadaMs);
    this.reloj.unref?.();
  }
  onModuleDestroy() {
    if (this.reloj) clearInterval(this.reloj);
  }

  /** todas las corredoras con Portalfirma conectado */
  async ronda() {
    const cs = await this.db.conexion.findMany({
      where: { proveedor: 'portalfirma_api', dueno: 'corredora', estado: 'activa' },
      select: { corredoraId: true },
    });
    for (const c of cs)
      await this.revisarCorredora(c.corredoraId).catch((e: Error) =>
        this.log.warn(`corredora ${c.corredoraId}: ${e.message}`),
      );
  }

  /** una corredora (si ya se está revisando, espera esa misma vuelta) */
  revisarCorredora(corredoraId: string, minimoMs = CADA_DOC_MS) {
    let p = this.enCurso.get(corredoraId);
    if (!p) {
      p = this.vuelta(corredoraId, minimoMs).finally(() => this.enCurso.delete(corredoraId));
      this.enCurso.set(corredoraId, p);
    }
    return p;
  }

  /**
   * Un evento de Portalfirma (document.stage, document.signatories, document.legalized) de un proceso de la corredora: adelanta su
   * revisión (si ya hay una en curso, otra al terminar). Solo si la operación es de Asset. Nunca lanza.
   */
  async alEvento(corredoraId: string, b: Record<string, unknown>) {
    try {
      const op = Number(b?.operation);
      if (!Number.isFinite(op) || op <= 0) return false;
      const es =
        (await this.db.firma.count({ where: { corredoraId, operacion: op, eliminadoEn: null } })) > 0 ||
        (
          await this.db.$queryRaw<{ n: number }[]>`
            SELECT 1 AS n FROM negocios n
            WHERE n.corredora_id = ${corredoraId}::uuid AND n.eliminado_en IS NULL AND jsonb_typeof(n.datos->'firmas') = 'object'
              AND EXISTS (SELECT 1 FROM jsonb_each(n.datos->'firmas') e
                          WHERE jsonb_typeof(e.value) = 'object' AND e.value->>'operacion' = ${String(op)})
            LIMIT 1`
        ).length > 0;
      if (!es) return false;
      this.log.log(`evento ${String(b.event)} de la operación ${op}`);
      const p = this.enCurso.get(corredoraId);
      const otra = () => void this.revisarCorredora(corredoraId, 0).catch((e: Error) => this.log.warn(e.message));
      if (p) void p.finally(otra);
      else otra();
      return true;
    } catch (e) {
      this.log.warn(`evento de Portalfirma: ${(e as Error).message}`);
      return false;
    }
  }

  private async vuelta(corredoraId: string, minimoMs: number) {
    const antes = new Date(Date.now() - minimoMs);
    const cambios: string[] = [];
    let revisadas = 0;
    // ---- lo que hay que mirar: documentos en firma y firmas de etapas de negocios sin terminar
    const firmas = await this.db.firma.findMany({
      where: {
        corredoraId,
        eliminadoEn: null,
        operacion: { not: null },
        estado: { notIn: FINALES },
        OR: [{ revisadoEn: null }, { revisadoEn: { lt: antes } }],
      },
      orderBy: { revisadoEn: { sort: 'asc', nulls: 'first' } },
      take: MAX_POR_VUELTA,
    });
    const ids = await this.db.$queryRaw<{ id: string }[]>`
      SELECT n.id FROM negocios n
      WHERE n.corredora_id = ${corredoraId}::uuid AND n.estado = 'abierto' AND n.eliminado_en IS NULL
        AND jsonb_typeof(n.datos->'firmas') = 'object'
        AND EXISTS (SELECT 1 FROM jsonb_each(n.datos->'firmas') e
                    WHERE jsonb_typeof(e.value) = 'object' AND coalesce(e.value->>'operacion', '') <> ''
                      AND coalesce(e.value->>'estado', '') <> 'firmado'
                      AND coalesce(e.value->>'revisado', '') < ${antes.toISOString()})
      LIMIT ${MAX_POR_VUELTA}`;
    const negocios = ids.length ? await this.db.negocio.findMany({ where: { id: { in: ids.map((x) => x.id) } } }) : [];
    const ops = [
      ...firmas.map((f) => f.operacion as number),
      ...negocios.flatMap((n) =>
        Object.values(((n.datos as Record<string, unknown>)?.firmas as Record<string, FirmaNegocio>) ?? {})
          .map((f) => Number(f?.operacion))
          .filter((x) => x > 0),
      ),
    ];
    if (!ops.length) return { revisadas, cambios };
    // ---- una sola pasada por el listado de Portalfirma (getAll), sin pedir el detalle de cada operación
    // lo que envió un usuario con credenciales propias de Portalfirma se busca con las suyas; lo demás (y lo que no aparezca ahí),
    // con las de la corredora
    const propios = await this.api.usuariosConCredenciales(corredoraId);
    const estados = new Map<number, Detalle>();
    const porUsuario = new Map<string, number[]>();
    for (const f of firmas)
      if (f.enviadoPorId && propios.has(f.enviadoPorId))
        porUsuario.set(f.enviadoPorId, [...(porUsuario.get(f.enviadoPorId) ?? []), f.operacion as number]);
    for (const [usuarioId, l] of porUsuario) {
      const m = await this.api
        .estadosDeOperaciones({ corredoraId, usuarioId }, l)
        .catch(
          (e: Error) => (
            this.log.warn(`credenciales propias de ${usuarioId}: ${e.message}`),
            new Map<number, Detalle>()
          ),
        );
      for (const [op, d] of m) estados.set(op, d);
    }
    const resto = [...new Set(ops)].filter((op) => !estados.has(op));
    if (resto.length)
      try {
        for (const [op, d] of await this.api.estadosDeOperaciones(corredoraId, resto)) estados.set(op, d);
      } catch (e) {
        if (!estados.size) throw e; // sin sesión de la corredora y nada con credenciales propias: 409 como siempre
        this.log.warn(`corredora ${corredoraId}: ${(e as Error).message}`);
      }
    for (const f of firmas) {
      const d = estados.get(f.operacion as number);
      if (!d) {
        // no apareció en el listado: se mira en la próxima vuelta
        await this.db.$executeRaw`UPDATE firmas SET revisado_en = now() WHERE id = ${f.id}`;
        continue;
      }
      revisadas++;
      cambios.push(...(await this.aplicarFirma(f, d)));
    }
    for (const n of negocios) {
      const r = await this.aplicarNegocio(n, antes, estados);
      revisadas += r.revisadas;
      cambios.push(...r.cambios);
    }
    return { revisadas, cambios };
  }

  /**
   * Baja de Portalfirma el PDF ya firmado y lo deja en Drive (el de la empresa y el de quien lo envió, si los conectaron), junto a la copia
   * que se subió al enviarlo, en la carpeta de su negocio. Nunca lanza: si falla, el documento queda firmado igual y se anota en el log.
   */
  private async copiarFirmadoADrive(f: Firma, d: Detalle) {
    try {
      // el detalle de Portalfirma trae el contrato como processId (con ese id el servicio de archivos entrega el PDF firmado)
      const contrato = String(
        (d.processId as string) ||
          (d.contractId as string) ||
          (d.contract_id as string) ||
          ((d.contract as Detalle | undefined)?.id as string) ||
          '',
      );
      if (!contrato) return;
      const pdf = await this.pf.archivoDeCorredora(f.corredoraId, contrato);
      const bytes = Buffer.from(pdf.base64, 'base64');
      const prop = f.propiedadIds[0]
        ? await this.db.propiedad.findUnique({ where: { id: f.propiedadIds[0] }, select: { codigo: true } })
        : null;
      const nombre = `${f.documento} (firmado)${prop ? ` - ${prop.codigo}` : ''}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
      await this.google.subirDocumento({
        corredoraId: f.corredoraId,
        usuarioId: f.enviadoPorId,
        nombre,
        bytes,
        ref: { tipo: tipoDeDocumento(f.documento), propiedadId: f.propiedadIds[0] ?? null, negocioId: f.negocioId },
      });
    } catch (e) {
      this.log.warn(
        `drive: no pude copiar el documento firmado de la operación ${f.operacion}: ${(e as Error).message}`,
      );
    }
  }

  /** guarda lo que dijo Portalfirma de un documento; devuelve los cambios (y los avisa) */
  private async aplicarFirma(f: Firma, d: Detalle): Promise<string[]> {
    const previos = (f.firmantes as Firmante[]) || [];
    const x = leerDetalle(d, previos);
    const doc = f.documento;
    const cambios: string[] = [];
    const yaFirmaron = new Set(previos.filter((s) => s.firmo).map((s) => rutLimpio(s.rut)));
    for (const s of x.firmantes)
      if (s.firmo && !yaFirmaron.has(rutLimpio(s.rut)))
        cambios.push(`${s.nombre || 'Un firmante'}${s.calidad ? ` (${s.calidad})` : ''} firmó «${doc}»`);
    if (x.estado === 'firmado' && f.estado !== 'firmado') cambios.push(`«${doc}» quedó firmado por todos`);
    if (x.legalizado && !f.legalizado) cambios.push(`«${doc}» quedó legalizado`);
    const firmantes = x.firmantes.map((s) => {
      const p: Firmante = previos.find((y) => y.rut && rutLimpio(y.rut) === rutLimpio(s.rut)) || {};
      return {
        ...p,
        nombre: s.nombre || p.nombre,
        rut: s.rut ? fmtRut(s.rut) : p.rut || '',
        rol: s.calidad || p.rol || '',
        firmo: s.firmo,
        // el listado de Portalfirma (getAll) no trae correo ni celular: quedan los que guardó Asset
        email: s.email || p.email || '',
        telefono: s.telefono || p.telefono || '',
      };
    });
    const ahora = new Date();
    const igual = x.estado === f.estado && x.legalizado === f.legalizado && igualJson(firmantes, previos);
    if (igual) {
      // nada nuevo: solo la hora de revisión (sin cambiar la versión: no hay nada que la app deba bajar)
      await this.db.$executeRaw`UPDATE firmas SET revisado_en = ${ahora} WHERE id = ${f.id}`;
      return [];
    }
    const r = await this.db.firma.updateMany({
      where: { id: f.id, version: f.version },
      data: {
        estado: x.estado,
        legalizado: x.legalizado,
        firmados: firmantes.filter((s) => s.firmo).length,
        total: firmantes.length,
        firmantes: firmantes,
        revisadoEn: ahora,
        ...(x.estado === 'firmado' && f.estado !== 'firmado' ? { firmadoEn: ahora } : {}),
        version: { increment: 1 },
      },
    });
    // quedó firmado por todos: una copia del PDF firmado a Drive (empresa y usuario), en la carpeta de su negocio
    if (r.count && x.estado === 'firmado' && f.estado !== 'firmado') void this.copiarFirmadoADrive(f, d);
    if (!r.count || !cambios.length) return [];
    const texto = `${cambios.join(' · ')} (operación ${f.operacion})`;
    await this.actividad
      .registrar(
        f.propiedadIds.map((p) => ({
          corredoraId: f.corredoraId,
          entidadTipo: 'propiedad' as const,
          entidadId: p,
          texto,
        })),
      )
      .catch(() => null);
    if (f.enviadoPorId)
      await this.avisos.crear({
        corredoraId: f.corredoraId,
        usuarioId: f.enviadoPorId,
        tipo: 'firmas',
        texto,
        datos: { operacion: f.operacion, propiedadIds: f.propiedadIds, negocioId: f.negocioId },
      });
    // además, por WhatsApp a quien lo envió (sin esperar y sin que un fallo frene la revisión)
    const faltan = firmantes.filter((s) => !s.firmo).map((s) => String(s.nombre || 'un firmante'));
    void this.avisoFirma
      .avisar({
        corredoraId: f.corredoraId,
        enviadoPorId: f.enviadoPorId,
        operacion: f.operacion,
        documento: doc,
        firmados: firmantes.length - faltan.length,
        total: firmantes.length,
        faltan,
        cambios,
        completo: x.estado === 'firmado',
      })
      .catch(() => null);
    return cambios;
  }

  private async aplicarNegocio(n: Negocio, antes: Date, estados: Map<number, Detalle>) {
    const datos = { ...((n.datos as Record<string, unknown>) ?? {}) };
    const firmas = { ...((datos.firmas as Record<string, FirmaNegocio>) ?? {}) };
    const avisos: NuevoAviso[] = [];
    const cambios: string[] = [];
    let revisadas = 0;
    let cambio = false;
    const titulo = await this.titulo(n);
    for (const [etapaId, f0] of Object.entries(firmas)) {
      if (!f0?.operacion || f0.estado === 'firmado' || String(f0.revisado || '') >= antes.toISOString()) continue;
      const f: FirmaNegocio = { ...f0 };
      try {
        const d = estados.get(Number(f.operacion));
        if (!d) throw new Error(`la operación ${f.operacion} no aparece en Portalfirma`);
        revisadas++;
        const sig = (d.signatories as Detalle[]) || [];
        f.firmados = sig.filter((s) => s.signed).length;
        f.total = sig.length;
        f.error = null;
        if (d.status === 'finalized') {
          f.estado = 'firmado';
          f.firmado = new Date().toISOString();
          if (n.etapa === etapaId || etapaId === 'entrega_acta') f.avanzar = true; // el servidor mueve el negocio (el acta de entrega: deja la propiedad arrendada)
          const m = `${titulo}: se firmó el documento de la etapa «${etapaId}» (operación ${f.operacion}).`;
          cambios.push(m);
          const quien = n.corredorId ?? n.creadoPorId;
          if (quien)
            avisos.push({
              corredoraId: n.corredoraId,
              usuarioId: quien,
              tipo: 'firma_negocio',
              texto: m,
              datos: { negocioId: n.id, etapa: etapaId, operacion: f.operacion, avanzar: !!f.avanzar },
            });
        }
      } catch (e) {
        if (e instanceof ConflictException) throw e;
        f.error = (e as Error).message.slice(0, 300);
      }
      f.revisado = new Date().toISOString();
      firmas[etapaId] = f;
      cambio = true;
    }
    if (!cambio) return { revisadas, cambios: [] };
    datos.firmas = firmas;
    const r = await this.db.negocio.updateMany({
      where: { id: n.id, version: n.version },
      data: { datos: datos as Prisma.InputJsonObject, version: { increment: 1 } },
    });
    if (!r.count) return { revisadas, cambios: [] }; // la app lo cambió entremedio: la próxima vuelta
    if (cambios.length) {
      await this.actividad
        .registrar(
          cambios.map((t) => ({
            corredoraId: n.corredoraId,
            entidadTipo: 'negocio' as const,
            entidadId: n.id,
            ref2: n.propiedadId,
            texto: t,
          })),
        )
        .catch(() => null);
      await this.avisos.crear(avisos);
      // el negocio avanza solo en el servidor (a la etapa siguiente o cerrado): ya no depende de que el corredor tenga su app abierta
      for (const [etapaId, f] of Object.entries(firmas))
        if (f.avanzar)
          await this.modulo
            .get((await import('../negocios/negocio-acciones.js')).NegocioAccionesService, { strict: false })
            .avanzarPorFirma(n.corredoraId, n.id, etapaId)
            .catch((e: Error) => this.log.warn(`avance del negocio ${n.id}: ${e.message}`));
    }
    return { revisadas, cambios };
  }

  private async titulo(n: Negocio) {
    const [p, c] = await Promise.all([
      n.propiedadId
        ? this.db.propiedad.findUnique({ where: { id: n.propiedadId }, select: { codigo: true, titulo: true } })
        : null,
      n.clienteId ? this.db.persona.findUnique({ where: { id: n.clienteId }, select: { nombre: true } }) : null,
    ]);
    return [p ? p.titulo || p.codigo : 'Sin propiedad', c?.nombre].filter(Boolean).join(' · ');
  }
}

/** /v1/portalfirma/eventos/<token> — los avisos de Portalfirma (callbackUrl de sendToSign). Público: lo protege el token firmado */
@Controller('portalfirma')
export class PortalfirmaEventosController {
  constructor(
    private readonly s: FirmasRondaService,
    private readonly api: PortalfirmaApiService,
  ) {}

  @Publico()
  @Post('eventos/:token')
  @HttpCode(200)
  evento(@Param('token') token: string, @Body() b: Record<string, unknown>) {
    const corredoraId = this.api.corredoraDeEventos(token);
    if (!corredoraId) throw new NotFoundException();
    void this.s.alEvento(corredoraId, b ?? {});
    return { ok: true };
  }
}

@Controller('firmas')
export class FirmasRondaController {
  constructor(private readonly s: FirmasRondaService) {}

  /** «revisar ahora»: lo que está en firma en la corredora (lo revisado hace menos de 30 s no se repite) */
  @Post('revisar')
  @HttpCode(200)
  revisar(@UsuarioActual() u: UsuarioToken) {
    return this.s.revisarCorredora(u.corredoraId, 30_000);
  }
}
