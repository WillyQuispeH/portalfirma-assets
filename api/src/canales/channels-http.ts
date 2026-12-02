// Archivos que llegan por WhatsApp de Meta propio: Meta entrega un id y channels los baja con el token de la corredora
// (GET /v1/interno/whatsapp/media/:id). La API los guarda en R2 para que los asistentes los lean como cualquier otro archivo.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

@Injectable()
export class ChannelsHttp {
  private readonly url?: string;
  private readonly clave?: string;

  constructor(config: ConfigService<Env, true>) {
    this.url = config.get('CHANNELS_URL', { infer: true });
    this.clave = config.get('CHANNELS_CLAVE_INTERNA', { infer: true });
  }

  /** el archivo recibido (o null si no se pudo bajar: el enlace de Meta vence en minutos) */
  async media(corredoraId: string, mediaId: string): Promise<{ datos: Buffer; tipo: string } | null> {
    if (!this.url || !this.clave) return null;
    try {
      const r = await fetch(
        `${this.url}/v1/interno/whatsapp/media/${encodeURIComponent(mediaId)}?corredoraId=${corredoraId}`,
        { headers: { Authorization: `Bearer ${this.clave}` }, signal: AbortSignal.timeout(60_000) },
      );
      if (!r.ok) return null;
      return {
        datos: Buffer.from(await r.arrayBuffer()),
        tipo: r.headers.get('content-type') || 'application/octet-stream',
      };
    } catch {
      return null;
    }
  }
}
