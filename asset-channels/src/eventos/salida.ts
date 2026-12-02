// Bandeja de salida: los eventos para la API (mensajes, leads, cambios de conexión) se guardan primero en la base y un
// ciclo los envía. Si la API está caída o responde error, se reintentan con espera creciente (10 s, 20 s, 40 s… hasta 1 h):
// ningún mensaje se pierde. Cada envío va firmado (cabecera X-Asset-Channels-Firma, ver comun/firmas.ts).
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import type { Env } from '../config/env';
import { firmarEvento } from '../comun/firmas';
import { PrismaService } from '../prisma/prisma.service';

const LOTE = 50;
const ESPERA_MAX_MS = 60 * 60_000;

/** cuánto esperar antes del intento n (1, 2, 3…) */
export const esperaReintento = (intentos: number) => Math.min(10_000 * 2 ** Math.max(0, intentos - 1), ESPERA_MAX_MS);

@Injectable()
export class SalidaService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Salida');
  private readonly url?: string;
  private readonly secreto?: string;
  private readonly cadaMs: number;
  private reloj?: NodeJS.Timeout;
  private ocupado = false;
  /** se llama en cada vuelta antes de enviar (el webhook reprocesa lo que quedó a medias) */
  antesDeEnviar?: () => Promise<void>;

  constructor(
    private readonly db: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.url = config.get('API_EVENTOS_URL', { infer: true });
    this.secreto = config.get('EVENTOS_SECRETO', { infer: true });
    this.cadaMs = config.get('EVENTOS_CADA_SEG', { infer: true }) * 1000;
  }

  onModuleInit() {
    if (!this.cadaMs) return;
    if (!this.url || !this.secreto)
      this.log.warn('Sin API_EVENTOS_URL o EVENTOS_SECRETO: los eventos se guardan y no se envían');
    this.reloj = setInterval(() => void this.vuelta(), this.cadaMs);
  }

  onModuleDestroy() {
    if (this.reloj) clearInterval(this.reloj);
  }

  encolar(corredoraId: string, tipo: string, datos: Record<string, unknown>, tx: Prisma.TransactionClient = this.db) {
    return tx.eventoSaliente.create({ data: { corredoraId, tipo, datos: datos as Prisma.InputJsonValue } });
  }

  async vuelta() {
    if (this.ocupado) return;
    this.ocupado = true;
    try {
      await this.antesDeEnviar?.().catch((e: Error) => this.log.error(`reproceso: ${e.message}`));
      if (this.url && this.secreto) await this.enviarPendientes();
    } finally {
      this.ocupado = false;
    }
  }

  private async enviarPendientes() {
    const pendientes = await this.db.eventoSaliente.findMany({
      where: { enviadoEn: null, siguienteIntento: { lte: new Date() } },
      orderBy: { creadoEn: 'asc' },
      take: LOTE,
    });
    for (const ev of pendientes) {
      const cuerpo = JSON.stringify({
        id: ev.id,
        corredoraId: ev.corredoraId,
        tipo: ev.tipo,
        datos: ev.datos,
        creadoEn: ev.creadoEn.toISOString(),
      });
      try {
        const r = await fetch(this.url!, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Asset-Channels-Firma': firmarEvento(cuerpo, this.secreto!),
          },
          body: cuerpo,
          signal: AbortSignal.timeout(15_000),
        });
        if (!r.ok) throw new Error(`la API respondió ${r.status}`);
        await this.db.eventoSaliente.update({
          where: { id: ev.id },
          data: { enviadoEn: new Date(), ultimoError: null },
        });
      } catch (e) {
        const intentos = ev.intentos + 1;
        await this.db.eventoSaliente.update({
          where: { id: ev.id },
          data: {
            intentos,
            ultimoError: (e as Error).message.slice(0, 500),
            siguienteIntento: new Date(Date.now() + esperaReintento(intentos)),
          },
        });
        // si la API no responde, no tiene sentido seguir con el resto del lote en esta vuelta
        if (!(e as Error).message.startsWith('la API respondió')) break;
      }
    }
  }
}
