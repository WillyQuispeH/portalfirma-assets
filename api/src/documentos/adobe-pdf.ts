// Adobe PDF Services (REST): convierte Word → PDF (createpdf) y PDF → Word (exportpdf). Lo usa la revisión notarial.
// Flujo de Adobe: token OAuth (dura 24 h, se guarda en memoria) → POST /assets (URL de subida) → PUT del archivo →
// POST /operation/<op> → se consulta la dirección de «location» hasta que diga done → se baja el resultado.
// Credencial: ADOBE_CLIENT_ID y ADOBE_CLIENT_SECRET (developer.adobe.com, «OAuth Server-to-Server»). Sin ellas, disponible() es false.
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

export const MIME_PDF = 'application/pdf';
export const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** lo que espera Adobe como máximo por una conversión */
const ESPERA_MS = 120_000;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

@Injectable()
export class AdobePdfService {
  private readonly log = new Logger('Adobe');
  private token: { valor: string; vence: number } | null = null;

  constructor(private readonly config: ConfigService<Env, true>) {}

  private get id() {
    return this.config.get('ADOBE_CLIENT_ID', { infer: true });
  }
  private get secreto() {
    return this.config.get('ADOBE_CLIENT_SECRET', { infer: true });
  }
  private get base() {
    return this.config.get('ADOBE_URL', { infer: true });
  }

  disponible() {
    return !!(this.id && this.secreto);
  }

  /** Word (.docx) → PDF */
  aPdf(docx: Buffer) {
    return this.convertir(docx, MIME_DOCX, 'createpdf', {});
  }

  /** PDF → Word (.docx) */
  aWord(pdf: Buffer) {
    return this.convertir(pdf, MIME_PDF, 'exportpdf', { targetFormat: 'docx' });
  }

  private async convertir(bytes: Buffer, mime: string, op: string, extra: Record<string, unknown>): Promise<Buffer> {
    if (!this.disponible()) throw new ServiceUnavailableException('La conversión de documentos no está configurada.');
    try {
      const h = await this.cabeceras();
      const a = await this.json<{ uploadUri: string; assetID: string }>(`${this.base}/assets`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ mediaType: mime }),
      });
      const s = await fetch(a.uploadUri, {
        method: 'PUT',
        headers: { 'Content-Type': mime },
        body: new Uint8Array(bytes),
      });
      if (!s.ok) throw new Error(`subida ${s.status}`);
      const r = await fetch(`${this.base}/operation/${op}`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ assetID: a.assetID, ...extra }),
      });
      if (r.status !== 201) throw new Error(`${op} ${r.status}: ${(await r.text()).slice(0, 300)}`);
      const donde = r.headers.get('location');
      if (!donde) throw new Error(`${op}: sin location`);
      const fin = Date.now() + ESPERA_MS;
      let pausa = 800;
      while (Date.now() < fin) {
        await dormir(pausa);
        pausa = Math.min(pausa * 1.4, 3000);
        const e = await this.json<{ status: string; asset?: { downloadUri: string }; error?: { message?: string } }>(
          donde,
          { headers: h },
        );
        if (e.status === 'in progress') continue;
        if (e.status !== 'done' || !e.asset) throw new Error(`${op}: ${e.error?.message || e.status}`);
        const d = await fetch(e.asset.downloadUri);
        if (!d.ok) throw new Error(`descarga ${d.status}`);
        return Buffer.from(await d.arrayBuffer());
      }
      throw new Error(`${op}: Adobe no terminó a tiempo`);
    } catch (e) {
      this.log.warn(`conversión ${op}: ${(e as Error).message}`);
      throw new ServiceUnavailableException(
        op === 'createpdf'
          ? 'No se pudo convertir el Word a PDF. Revisa que el archivo abra bien en Word y vuelve a intentarlo.'
          : 'No se pudo convertir el PDF a Word. Vuelve a intentarlo en unos minutos.',
      );
    }
  }

  private async cabeceras() {
    if (!this.token || this.token.vence < Date.now() + 60_000) {
      const r = await fetch(`${this.base}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: this.id!, client_secret: this.secreto! }),
      });
      const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
      if (!r.ok || !j.access_token) throw new Error(`token ${r.status}`);
      this.token = { valor: j.access_token, vence: Date.now() + (j.expires_in ?? 3600) * 1000 };
    }
    return { Authorization: `Bearer ${this.token.valor}`, 'X-API-Key': this.id!, 'Content-Type': 'application/json' };
  }

  private async json<T>(url: string, init: RequestInit): Promise<T> {
    const r = await fetch(url, init);
    const t = await r.text();
    if (!r.ok) throw new Error(`${new URL(url).pathname} ${r.status}: ${t.slice(0, 300)}`);
    return JSON.parse(t) as T;
  }
}
