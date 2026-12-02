/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument -- respuestas de Meta sin tipos */
// Cliente mínimo de la Graph API de Meta (fetch). Todas las llamadas pasan por aquí: así los errores de Meta llegan
// siempre como ErrorMeta, con su código (190 = token vencido o revocado → hay que volver a conectar).
// Fuera de producción, META_GRAPH_URL y META_DIALOGO_URL apuntan a otro Meta (las pruebas levantan uno falso).
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

export class ErrorMeta extends Error {
  constructor(
    mensaje: string,
    readonly codigo: number | undefined,
    readonly subcodigo: number | undefined,
    readonly status: number,
  ) {
    super(mensaje);
  }
  /** el token ya no sirve: vencido, revocado o la persona cambió su clave */
  get tokenVencido() {
    return this.codigo === 190 || this.codigo === 102;
  }
}

type Params = Record<string, string | number | boolean | undefined>;

export interface InfoToken {
  app_id?: string;
  type?: string;
  user_id?: string;
  expires_at?: number;
  is_valid?: boolean;
  scopes?: string[];
  granular_scopes?: { scope: string; target_ids?: string[] }[];
}

@Injectable()
export class MetaGraph {
  readonly appId: string;
  readonly secreto: string;
  readonly version: string;
  readonly graph: string;
  readonly dialogo: string;

  constructor(config: ConfigService<Env, true>) {
    const prod = config.get('NODE_ENV', { infer: true }) === 'production';
    this.appId = config.get('META_APP_ID', { infer: true }) ?? '';
    this.secreto = config.get('META_APP_SECRET', { infer: true }) ?? '';
    this.version = config.get('META_GRAPH_VERSION', { infer: true });
    const sinBarra = (u?: string) => u?.replace(/\/+$/, '');
    this.graph = (!prod && sinBarra(config.get('META_GRAPH_URL', { infer: true }))) || 'https://graph.facebook.com';
    this.dialogo = (!prod && sinBarra(config.get('META_DIALOGO_URL', { infer: true }))) || 'https://www.facebook.com';
  }

  get configurado() {
    return !!(this.appId && this.secreto);
  }

  exigirConfigurado() {
    if (!this.configurado)
      throw new ServiceUnavailableException('La app de Meta no está configurada en este servidor.');
  }

  /** token de la app («id|secreto»): para debug_token */
  get tokenApp() {
    return `${this.appId}|${this.secreto}`;
  }

  url(ruta: string, q: Params = {}) {
    const u = new URL(`${this.graph}/${this.version}/${ruta.replace(/^\/+/, '')}`);
    for (const [k, v] of Object.entries(q)) if (v !== undefined) u.searchParams.set(k, String(v));
    return u.toString();
  }

  private async pedir<T>(metodo: string, ruta: string, token: string | null, q: Params, cuerpo?: unknown): Promise<T> {
    const r = await fetch(this.url(ruta, q), {
      method: metodo,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const texto = await r.text();
    let json: any = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      /* respuesta que no es JSON */
    }
    if (!r.ok || json?.error) {
      const e = json?.error ?? {};
      throw new ErrorMeta(
        e.error_user_msg || e.message || `Meta respondió ${r.status}`,
        e.code,
        e.error_subcode,
        r.status,
      );
    }
    return json as T;
  }

  get = <T = any>(ruta: string, token: string | null, q: Params = {}) => this.pedir<T>('GET', ruta, token, q);
  post = <T = any>(ruta: string, token: string | null, cuerpo?: unknown, q: Params = {}) =>
    this.pedir<T>('POST', ruta, token, q, cuerpo ?? {});
  borrar = <T = any>(ruta: string, token: string | null, q: Params = {}) => this.pedir<T>('DELETE', ruta, token, q);

  /** todas las páginas de un listado (sigue paging.next, hasta 20 páginas) */
  async todo<T>(ruta: string, token: string, q: Params = {}): Promise<T[]> {
    const filas: T[] = [];
    let after: string | undefined;
    for (let i = 0; i < 20; i++) {
      const r = await this.get<{ data?: T[]; paging?: { cursors?: { after?: string }; next?: string } }>(ruta, token, {
        limit: 100,
        ...q,
        after,
      });
      filas.push(...(r.data ?? []));
      after = r.paging?.next ? r.paging.cursors?.after : undefined;
      if (!after) break;
    }
    return filas;
  }

  /** canjea el código de autorización por un token (sin redirect_uri cuando viene del registro insertado de WhatsApp) */
  canjear(codigo: string, redirectUri?: string) {
    return this.get<{ access_token: string; token_type?: string; expires_in?: number }>('oauth/access_token', null, {
      client_id: this.appId,
      client_secret: this.secreto,
      redirect_uri: redirectUri,
      code: codigo,
    });
  }

  /** token de usuario corto → largo (~60 días). Si ya es largo o de usuario de sistema, Meta lo rechaza y queda el mismo. */
  async alargar(token: string): Promise<string> {
    try {
      const r = await this.get<{ access_token: string }>('oauth/access_token', null, {
        grant_type: 'fb_exchange_token',
        client_id: this.appId,
        client_secret: this.secreto,
        fb_exchange_token: token,
      });
      return r.access_token || token;
    } catch {
      return token;
    }
  }

  /** qué es un token: de quién, qué permisos y cuándo vence (expires_at 0 = no vence) */
  async depurar(token: string): Promise<InfoToken> {
    const r = await this.get<{ data?: InfoToken }>('debug_token', this.tokenApp, { input_token: token });
    return r.data ?? {};
  }
}

/** expires_at de debug_token → fecha (0 o vacío = no vence) */
export const venceEn = (info: InfoToken) => (info.expires_at ? new Date(info.expires_at * 1000) : null);
