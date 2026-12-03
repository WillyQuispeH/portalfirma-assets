// Consumo de IA para soporte: /v1/soporte/ia. SOLO LECTURA. Cuánto gasta cada corredora (y cada usuario) de la IA de la
// plataforma, con qué clave (solo «sk-ant-…x9Qa») y en qué (uso y modelo). Sale de la tabla ia_consumo, que llena IaService
// en cada llamada. Solo entran los correos de PLATAFORMA_REVISORES.
//  · GET /soporte/ia/consumo?dias=30 (sin dias: todo)   todas las corredoras: totales, ranking, claves y consumo por día;
//  · GET /soporte/ia/consumo/:corredoraId?dias=30       una corredora: por usuario, por uso, por modelo, por clave y por día.
// «Tokens» = entrada + salida + caché (lectura y escritura). Lo que no tiene usuario es lo que hace el sistema por la corredora
// (Sofía y Tomás atendiendo clientes, análisis de leads, postventa…). Es solo un registro: no limita ni bloquea nada.
import { Controller, Get, Injectable, NotFoundException, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { ZodPipe } from '../comun/zod.pipe';
import { UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { SoporteService } from './soporte';

// sin tope: solo registros. Sin «dias» se devuelve todo el historial
const periodoQ = z.object({ dias: z.coerce.number().int().min(1).optional() });
const corredoraP = z.uuid();

interface Fila {
  llamadas: bigint;
  entrada: bigint;
  salida: bigint;
  cache_lectura: bigint;
  cache_escritura: bigint;
}
const num = (v: bigint | number | null | undefined) => Number(v ?? 0);
const cifras = (f: Fila) => ({
  llamadas: num(f.llamadas),
  entrada: num(f.entrada),
  salida: num(f.salida),
  cacheLectura: num(f.cache_lectura),
  cacheEscritura: num(f.cache_escritura),
  tokens: num(f.entrada) + num(f.salida) + num(f.cache_lectura) + num(f.cache_escritura),
});
const SUMAS = `count(*) AS llamadas, coalesce(sum(entrada),0) AS entrada, coalesce(sum(salida),0) AS salida,
  coalesce(sum(cache_lectura),0) AS cache_lectura, coalesce(sum(cache_escritura),0) AS cache_escritura`;

@Injectable()
export class SoporteIaService {
  constructor(private readonly db: PrismaService) {}

  private desde(dias?: number) {
    return dias ? new Date(Date.now() - dias * 24 * 3600 * 1000) : new Date(0);
  }

  /** consumo por día (hora de Chile) */
  private porDia(corredoraId: string | null, desde: Date) {
    return this.db.$queryRawUnsafe<(Fila & { dia: string })[]>(
      `SELECT to_char((creado_en AT TIME ZONE 'America/Santiago')::date, 'YYYY-MM-DD') AS dia, ${SUMAS}
       FROM ia_consumo WHERE creado_en >= $1 ${corredoraId ? 'AND corredora_id = $2::uuid' : ''}
       GROUP BY 1 ORDER BY 1`,
      ...(corredoraId ? [desde, corredoraId] : [desde]),
    );
  }

  /** campo es una columna fija («uso» o «modelo»), nunca texto del usuario */
  private agrupar<T>(campo: 'uso' | 'modelo', corredoraId: string, desde: Date) {
    return this.db.$queryRawUnsafe<(Fila & T)[]>(
      `SELECT ${campo}, ${SUMAS} FROM ia_consumo WHERE corredora_id = $1::uuid AND creado_en >= $2 GROUP BY ${campo}`,
      corredoraId,
      desde,
    );
  }

  private porClave(corredoraId: string | null, desde: Date) {
    return this.db.$queryRawUnsafe<(Fila & { clave: string | null })[]>(
      `SELECT clave, ${SUMAS} FROM ia_consumo WHERE creado_en >= $1 ${corredoraId ? 'AND corredora_id = $2::uuid' : ''}
       GROUP BY clave ORDER BY (coalesce(sum(entrada),0) + coalesce(sum(salida),0) + coalesce(sum(cache_lectura),0) + coalesce(sum(cache_escritura),0)) DESC`,
      ...(corredoraId ? [desde, corredoraId] : [desde]),
    );
  }

  async general(dias?: number) {
    const desde = this.desde(dias);
    const [corredoras, claves, dia] = await Promise.all([
      this.db.$queryRaw<(Fila & { id: string; nombre: string; usuarios: bigint })[]>`
        SELECT c.id::text AS id, c.nombre, count(*) AS llamadas, coalesce(sum(i.entrada),0) AS entrada, coalesce(sum(i.salida),0) AS salida,
               coalesce(sum(i.cache_lectura),0) AS cache_lectura, coalesce(sum(i.cache_escritura),0) AS cache_escritura,
               count(DISTINCT i.usuario_id) AS usuarios
        FROM ia_consumo i JOIN corredoras c ON c.id = i.corredora_id
        WHERE i.creado_en >= ${desde}
        GROUP BY c.id, c.nombre`,
      this.porClave(null, desde),
      this.porDia(null, desde),
    ]);
    const lista = corredoras
      .map((c) => ({ corredoraId: c.id, nombre: c.nombre, usuarios: num(c.usuarios), ...cifras(c) }))
      .sort((a, b) => b.tokens - a.tokens);
    const total = lista.reduce(
      (t, c) => ({
        llamadas: t.llamadas + c.llamadas,
        entrada: t.entrada + c.entrada,
        salida: t.salida + c.salida,
        cacheLectura: t.cacheLectura + c.cacheLectura,
        cacheEscritura: t.cacheEscritura + c.cacheEscritura,
        tokens: t.tokens + c.tokens,
      }),
      { llamadas: 0, entrada: 0, salida: 0, cacheLectura: 0, cacheEscritura: 0, tokens: 0 },
    );
    return {
      dias: dias ?? null,
      desde: dias ? desde.toISOString() : null,
      total,
      corredoras: lista,
      claves: claves.map((c) => ({ clave: c.clave, ...cifras(c) })),
      porDia: dia.map((d) => ({ dia: d.dia, ...cifras(d) })),
    };
  }

  async deCorredora(corredoraId: string, dias?: number) {
    const desde = this.desde(dias);
    const [corredora, usuarios, usos, modelos, claves, dia] = await Promise.all([
      this.db.corredora.findUnique({ where: { id: corredoraId }, select: { id: true, nombre: true } }),
      this.db.$queryRaw<
        (Fila & { usuario_id: string | null; nombre: string | null; email: string | null; activo: boolean | null })[]
      >`
        SELECT i.usuario_id::text AS usuario_id, u.nombre, u.email, u.activo, count(*) AS llamadas,
               coalesce(sum(i.entrada),0) AS entrada, coalesce(sum(i.salida),0) AS salida,
               coalesce(sum(i.cache_lectura),0) AS cache_lectura, coalesce(sum(i.cache_escritura),0) AS cache_escritura
        FROM ia_consumo i LEFT JOIN usuarios u ON u.id = i.usuario_id
        WHERE i.corredora_id = ${corredoraId}::uuid AND i.creado_en >= ${desde}
        GROUP BY i.usuario_id, u.nombre, u.email, u.activo`,
      this.agrupar<{ uso: string }>('uso', corredoraId, desde),
      this.agrupar<{ modelo: string }>('modelo', corredoraId, desde),
      this.porClave(corredoraId, desde),
      this.porDia(corredoraId, desde),
    ]);
    if (!corredora) return null;
    const porTokens = <T extends { tokens: number }>(a: T, b: T) => b.tokens - a.tokens;
    return {
      dias: dias ?? null,
      desde: dias ? desde.toISOString() : null,
      corredora,
      // usuarioId null = lo que hace el sistema por la corredora (asistentes con clientes, análisis, postventa…)
      usuarios: usuarios
        .map((x) => ({ usuarioId: x.usuario_id, nombre: x.nombre, email: x.email, activo: x.activo, ...cifras(x) }))
        .sort(porTokens),
      usos: usos.map((x) => ({ uso: x.uso, ...cifras(x) })).sort(porTokens),
      modelos: modelos.map((x) => ({ modelo: x.modelo, ...cifras(x) })).sort(porTokens),
      claves: claves.map((x) => ({ clave: x.clave, ...cifras(x) })),
      porDia: dia.map((d) => ({ dia: d.dia, ...cifras(d) })),
    };
  }
}

@Controller('soporte/ia')
export class SoporteIaController {
  constructor(
    private readonly s: SoporteIaService,
    private readonly soporte: SoporteService,
  ) {}

  @Get('consumo')
  async general(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(periodoQ)) q: z.infer<typeof periodoQ>) {
    await this.soporte.exigir(u);
    return this.s.general(q.dias);
  }

  @Get('consumo/:corredoraId')
  async deCorredora(
    @UsuarioActual() u: UsuarioToken,
    @Param('corredoraId', new ZodPipe(corredoraP)) corredoraId: string,
    @Query(new ZodPipe(periodoQ)) q: z.infer<typeof periodoQ>,
  ) {
    await this.soporte.exigir(u);
    const r = await this.s.deCorredora(corredoraId, q.dias);
    if (!r) throw new NotFoundException('No encontré esa corredora.');
    return r;
  }
}
