// Consumo de IA para soporte: /v1/soporte/ia. SOLO LECTURA. Cuánto gasta cada corredora (y cada usuario) de la IA de la
// plataforma, con qué clave (solo «sk-ant-…x9Qa») y en qué (uso y modelo). Sale de la tabla ia_consumo, que llena IaService
// en cada llamada. Solo entran los correos de PLATAFORMA_REVISORES.
//  · GET /soporte/ia/consumo?dias=30 (sin dias: todo)   todas las corredoras: totales, ranking, claves y consumo por día;
//  · GET /soporte/ia/consumo/:corredoraId?dias=30       una corredora: por usuario, por uso, por modelo, por clave y por día.
// «Tokens» = entrada + salida + caché (lectura y escritura). Lo que no tiene usuario es lo que hace el sistema por la corredora
// (Sofía y Tomás atendiendo clientes, análisis de leads, postventa…). Es solo un registro: no limita ni bloquea nada.
// La transcripción de audios (uso «transcripcion:<origen>», AssemblyAI u OpenAI) va aparte en «transcripcion»: se mide en
// segundos de audio, no en tokens, y no se suma a los tokens de la IA de texto.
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
/** solo la IA de texto (la transcripción se cuenta aparte) */
const TEXTO = `uso NOT LIKE 'transcripcion:%'`;
const AUDIO = `i.uso LIKE 'transcripcion:%'`;
/** segundos de audio (AssemblyAI y whisper-1 los anotan en «entrada» con el modelo «… (segundos)») */
const SEG = `CASE WHEN i.modelo LIKE '%(segundos)' THEN i.entrada ELSE 0 END`;
/** costo estimado en USD (precios 2026-12): AssemblyAI stt-3-7 + keyterms US$0,26/h; whisper-1 US$0,006/min;
 *  gpt-4o-transcribe US$6/M tokens de audio y US$10/M de texto; gpt-4o-mini-transcribe US$3/M y US$5/M */
const COSTO = `CASE
  WHEN i.modelo LIKE 'assemblyai%' THEN i.entrada * 0.26 / 3600
  WHEN i.modelo LIKE 'whisper%' THEN i.entrada * 0.006 / 60
  WHEN i.modelo LIKE 'gpt-4o-mini-transcribe%' THEN i.entrada * 3e-6 + i.salida * 5e-6
  ELSE i.entrada * 6e-6 + i.salida * 10e-6 END`;
const SUMAS_AUDIO = `count(*) AS llamadas, coalesce(sum(${SEG}),0) AS segundos,
  coalesce(sum(CASE WHEN i.modelo LIKE '%(segundos)' THEN 0 ELSE i.entrada + i.salida END),0) AS tokens,
  coalesce(sum(${COSTO}),0)::float8 AS costo`;
interface FilaAudio {
  llamadas: bigint;
  segundos: bigint;
  tokens: bigint;
  costo: number;
}
const usd = (v: number | null | undefined) => Math.round(Number(v ?? 0) * 10000) / 10000;
const audio = (f: FilaAudio) => ({
  llamadas: num(f.llamadas),
  segundos: num(f.segundos),
  tokens: num(f.tokens),
  costoUsd: usd(f.costo),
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
       FROM ia_consumo WHERE ${TEXTO} AND creado_en >= $1 ${corredoraId ? 'AND corredora_id = $2::uuid' : ''}
       GROUP BY 1 ORDER BY 1`,
      ...(corredoraId ? [desde, corredoraId] : [desde]),
    );
  }

  /** campo es una columna fija («uso» o «modelo»), nunca texto del usuario */
  private agrupar<T>(campo: 'uso' | 'modelo', corredoraId: string, desde: Date) {
    return this.db.$queryRawUnsafe<(Fila & T)[]>(
      `SELECT ${campo}, ${SUMAS} FROM ia_consumo WHERE ${TEXTO} AND corredora_id = $1::uuid AND creado_en >= $2 GROUP BY ${campo}`,
      corredoraId,
      desde,
    );
  }

  private porClave(corredoraId: string | null, desde: Date) {
    return this.db.$queryRawUnsafe<(Fila & { clave: string | null })[]>(
      `SELECT clave, ${SUMAS} FROM ia_consumo WHERE ${TEXTO} AND creado_en >= $1 ${corredoraId ? 'AND corredora_id = $2::uuid' : ''}
       GROUP BY clave ORDER BY (coalesce(sum(entrada),0) + coalesce(sum(salida),0) + coalesce(sum(cache_lectura),0) + coalesce(sum(cache_escritura),0)) DESC`,
      ...(corredoraId ? [desde, corredoraId] : [desde]),
    );
  }

  /** la transcripción de audios: totales, por modelo y clave, por uso, por corredora, por día y las últimas 100 peticiones */
  private async transcripcion(corredoraId: string | null, desde: Date) {
    const w = `${AUDIO} AND i.creado_en >= $1 ${corredoraId ? 'AND i.corredora_id = $2::uuid' : ''}`;
    const args = corredoraId ? [desde, corredoraId] : [desde];
    const q = <T>(sql: string) => this.db.$queryRawUnsafe<T[]>(sql, ...args);
    const [total, modelos, usos, corredoras, dia, ultimas] = await Promise.all([
      q<FilaAudio>(`SELECT ${SUMAS_AUDIO} FROM ia_consumo i WHERE ${w}`),
      q<FilaAudio & { modelo: string; clave: string | null }>(
        `SELECT i.modelo, i.clave, ${SUMAS_AUDIO} FROM ia_consumo i WHERE ${w} GROUP BY i.modelo, i.clave ORDER BY llamadas DESC`,
      ),
      q<FilaAudio & { uso: string }>(
        `SELECT i.uso, ${SUMAS_AUDIO} FROM ia_consumo i WHERE ${w} GROUP BY i.uso ORDER BY llamadas DESC`,
      ),
      corredoraId
        ? Promise.resolve([] as (FilaAudio & { id: string; nombre: string })[])
        : q<FilaAudio & { id: string; nombre: string }>(
            `SELECT c.id::text AS id, c.nombre, ${SUMAS_AUDIO} FROM ia_consumo i JOIN corredoras c ON c.id = i.corredora_id
             WHERE ${w} GROUP BY c.id, c.nombre ORDER BY costo DESC`,
          ),
      q<FilaAudio & { dia: string }>(
        `SELECT to_char((i.creado_en AT TIME ZONE 'America/Santiago')::date, 'YYYY-MM-DD') AS dia, ${SUMAS_AUDIO}
         FROM ia_consumo i WHERE ${w} GROUP BY 1 ORDER BY 1`,
      ),
      q<{
        id: bigint;
        creado_en: Date;
        corredora: string;
        usuario: string | null;
        uso: string;
        modelo: string;
        clave: string | null;
        entrada: number;
        salida: number;
        costo: number;
      }>(
        `SELECT i.id, i.creado_en, c.nombre AS corredora, u.nombre AS usuario, i.uso, i.modelo, i.clave, i.entrada, i.salida,
                (${COSTO})::float8 AS costo
         FROM ia_consumo i JOIN corredoras c ON c.id = i.corredora_id LEFT JOIN usuarios u ON u.id = i.usuario_id
         WHERE ${w} ORDER BY i.creado_en DESC LIMIT 100`,
      ),
    ]);
    return {
      total: audio(total[0] ?? { llamadas: 0n, segundos: 0n, tokens: 0n, costo: 0 }),
      modelos: modelos.map((x) => ({ modelo: x.modelo.replace(/ \(segundos\)$/, ''), clave: x.clave, ...audio(x) })),
      usos: usos.map((x) => ({ uso: x.uso.replace(/^transcripcion:/, ''), ...audio(x) })),
      corredoras: corredoras.map((x) => ({ corredoraId: x.id, nombre: x.nombre, ...audio(x) })),
      porDia: dia.map((x) => ({ dia: x.dia, ...audio(x) })),
      ultimas: ultimas.map((x) => {
        const seg = /\(segundos\)$/.test(x.modelo);
        return {
          id: String(x.id),
          fecha: x.creado_en.toISOString(),
          corredora: x.corredora,
          usuario: x.usuario,
          uso: x.uso.replace(/^transcripcion:/, ''),
          modelo: x.modelo.replace(/ \(segundos\)$/, ''),
          clave: x.clave,
          segundos: seg ? x.entrada : null,
          tokens: seg ? null : x.entrada + x.salida,
          costoUsd: usd(x.costo),
        };
      }),
    };
  }

  async general(dias?: number) {
    const desde = this.desde(dias);
    const [corredoras, claves, dia, transcripcion] = await Promise.all([
      this.db.$queryRaw<(Fila & { id: string; nombre: string; usuarios: bigint })[]>`
        SELECT c.id::text AS id, c.nombre, count(*) AS llamadas, coalesce(sum(i.entrada),0) AS entrada, coalesce(sum(i.salida),0) AS salida,
               coalesce(sum(i.cache_lectura),0) AS cache_lectura, coalesce(sum(i.cache_escritura),0) AS cache_escritura,
               count(DISTINCT i.usuario_id) AS usuarios
        FROM ia_consumo i JOIN corredoras c ON c.id = i.corredora_id
        WHERE i.creado_en >= ${desde} AND i.uso NOT LIKE 'transcripcion:%'
        GROUP BY c.id, c.nombre`,
      this.porClave(null, desde),
      this.porDia(null, desde),
      this.transcripcion(null, desde),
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
      transcripcion,
    };
  }

  async deCorredora(corredoraId: string, dias?: number) {
    const desde = this.desde(dias);
    const [corredora, usuarios, usos, modelos, claves, dia, transcripcion] = await Promise.all([
      this.db.corredora.findUnique({ where: { id: corredoraId }, select: { id: true, nombre: true } }),
      this.db.$queryRaw<
        (Fila & { usuario_id: string | null; nombre: string | null; email: string | null; activo: boolean | null })[]
      >`
        SELECT i.usuario_id::text AS usuario_id, u.nombre, u.email, u.activo, count(*) AS llamadas,
               coalesce(sum(i.entrada),0) AS entrada, coalesce(sum(i.salida),0) AS salida,
               coalesce(sum(i.cache_lectura),0) AS cache_lectura, coalesce(sum(i.cache_escritura),0) AS cache_escritura
        FROM ia_consumo i LEFT JOIN usuarios u ON u.id = i.usuario_id
        WHERE i.corredora_id = ${corredoraId}::uuid AND i.creado_en >= ${desde} AND i.uso NOT LIKE 'transcripcion:%'
        GROUP BY i.usuario_id, u.nombre, u.email, u.activo`,
      this.agrupar<{ uso: string }>('uso', corredoraId, desde),
      this.agrupar<{ modelo: string }>('modelo', corredoraId, desde),
      this.porClave(corredoraId, desde),
      this.porDia(corredoraId, desde),
      this.transcripcion(corredoraId, desde),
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
      transcripcion,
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
