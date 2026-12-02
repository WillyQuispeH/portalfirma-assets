// Rutas públicas que usa Meta (no llevan clave interna; cada una se protege a su manera):
//  · GET  /v1/meta/callback             vuelta de Facebook Login for Business (state de un solo uso);
//  · GET  /v1/meta/whatsapp?state=      página del registro insertado de WhatsApp;
//  · POST /v1/meta/whatsapp/finalizar   la página manda el código y la cuenta elegida (state de un solo uso);
//  · POST /v1/meta/borrar-datos         aviso de Meta para borrar los datos de una persona (signed_request firmado);
//  · GET  /v1/meta/borrar-datos/estado  la persona ve que su pedido quedó hecho;
//  · POST /v1/meta/desautorizar         la persona quitó la app en Facebook (signed_request firmado).
import { Body, Controller, Get, Header, HttpCode, Logger, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { randomBytes } from 'crypto';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { leerSignedRequest, usuarioDe } from '../comun/firmas';
import { pagina } from '../comun/pagina';
import { PrismaService } from '../prisma/prisma.service';
import { ConexionesService, type ResultadoConexion } from '../conexiones/conexiones';
import { MetaGraph } from './graph';
import { paginaWhatsapp } from './whatsapp-pagina';

class FinalizarWhatsappDto {
  @IsString() @MaxLength(200) state!: string;
  @IsString() @MaxLength(2000) codigo!: string;
  @IsOptional() @IsString() @MaxLength(40) wabaId?: string;
  @IsOptional() @IsString() @MaxLength(40) numeroId?: string;
  @IsOptional() @IsString() @MaxLength(40) negocioId?: string;
  @IsOptional() @IsBoolean() coexistencia?: boolean;
  /** dirección de la página que abrió el registro: una de las formas de redirect_uri con que Meta pudo emitir el código */
  @IsOptional() @IsString() @MaxLength(1000) pagina?: string;
}

class SignedRequestDto {
  @IsOptional() @IsString() @MaxLength(5000) signed_request?: string;
}

const NOMBRES: Record<string, string> = {
  PAGINA: 'página',
  INSTAGRAM: 'Instagram',
  WABA: 'cuenta de WhatsApp',
  NUMERO: 'número',
};

/** texto para la persona: qué quedó conectado y qué no se pudo tomar */
export function resumenConexion(r: ResultadoConexion): string {
  const cuenta = (tipo: string) => r.guardados.filter((a) => a.tipo === tipo).length;
  const partes: string[] = [];
  const p = cuenta('PAGINA');
  const ig = cuenta('INSTAGRAM');
  const n = cuenta('NUMERO');
  if (p) partes.push(`${p} ${p === 1 ? 'página' : 'páginas'}`);
  if (ig) partes.push(`${ig} ${ig === 1 ? 'cuenta' : 'cuentas'} de Instagram`);
  if (n) partes.push(`${n} ${n === 1 ? 'número' : 'números'} de WhatsApp`);
  let t = partes.length ? `Quedó conectado: ${partes.join(', ')}.` : 'No se encontraron cuentas para conectar.';
  if (r.enOtra.length)
    t += ` No se conectó ${r.enOtra.map((a) => `${NOMBRES[a.tipo]} ${a.nombre ?? a.externoId}`).join(', ')}: ya está en otra corredora.`;
  return t;
}

@Controller('meta')
export class MetaController {
  private readonly log = new Logger('Meta');

  constructor(
    private readonly conexiones: ConexionesService,
    private readonly meta: MetaGraph,
    private readonly db: PrismaService,
  ) {}

  @Get('callback')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async callback(@Query() q: { code?: string; state?: string; error?: string; error_description?: string }) {
    const p = await this.conexiones.tomarPendienteCualquiera(q.state);
    if (!p)
      return pagina(
        'No se pudo conectar',
        'Se acabó el tiempo para autorizar. Vuelve a Asset e inténtalo de nuevo.',
        false,
      );
    if (q.error || !q.code)
      return pagina(
        'No se conectó',
        q.error === 'access_denied'
          ? 'No se dio el permiso. Puedes cerrar esta ventana.'
          : `Meta respondió: ${q.error_description || q.error || 'sin código'}.`,
        false,
      );
    try {
      if (p.tipo === 'WHATSAPP') {
        const w = await this.conexiones.conectarWhatsappLogin(p, q.code);
        const ok = w.guardados.some((a) => a.tipo === 'NUMERO');
        return pagina(ok ? 'WhatsApp conectado' : 'Sin número', resumenConexion(w), ok);
      }
      const r = await this.conexiones.conectarFacebook(p, q.code);
      return pagina(
        r.guardados.length ? 'Facebook conectado' : 'Sin cuentas',
        resumenConexion(r),
        r.guardados.length > 0,
      );
    } catch (e) {
      this.log.warn(`callback de Facebook: ${(e as Error).message}`);
      return pagina('No se pudo conectar', `Meta no aceptó la autorización (${(e as Error).message}).`, false);
    }
  }

  @Get('whatsapp')
  async whatsapp(@Query('state') state: string | undefined, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html');
    const p = await this.conexiones.pendiente(state, 'WHATSAPP');
    if (!p || !this.conexiones.configWhatsapp)
      return res.send(pagina('No se pudo conectar', 'El enlace venció. Vuelve a Asset e inténtalo de nuevo.', false));
    const nonce = randomBytes(16).toString('base64');
    // el SDK de Meta abre una ventana emergente y le habla a esta página: necesita estos permisos
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        `script-src 'nonce-${nonce}' https://connect.facebook.net`,
        "style-src 'unsafe-inline'",
        'img-src * data:',
        "connect-src 'self' https://*.facebook.com https://*.facebook.net",
        'frame-src https://*.facebook.com https://*.facebook.net',
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; '),
    );
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    return res.send(
      paginaWhatsapp({
        appId: this.meta.appId,
        version: this.meta.version,
        configId: this.conexiones.configWhatsapp,
        state: state!,
        nonce,
      }),
    );
  }

  @Post('whatsapp/finalizar')
  @HttpCode(200)
  async finalizarWhatsapp(@Body() b: FinalizarWhatsappDto) {
    const p = await this.conexiones.tomarPendiente(b.state, 'WHATSAPP');
    if (!p)
      return {
        ok: false,
        titulo: 'No se pudo conectar',
        texto: 'Se acabó el tiempo. Vuelve a Asset e inténtalo de nuevo.',
      };
    try {
      const r = await this.conexiones.conectarWhatsapp(p, {
        codigo: b.codigo,
        wabaId: b.wabaId,
        numeroId: b.numeroId,
        negocioId: b.negocioId,
        coexistencia: b.coexistencia,
        pagina: b.pagina,
      });
      const ok = r.guardados.some((a) => a.tipo === 'NUMERO');
      return { ok, titulo: ok ? 'WhatsApp conectado' : 'Sin número', texto: resumenConexion(r) };
    } catch (e) {
      this.log.warn(`registro de WhatsApp: ${(e as Error).message}`);
      return { ok: false, titulo: 'No se pudo conectar', texto: `Meta respondió: ${(e as Error).message}.` };
    }
  }

  @Post('borrar-datos')
  @HttpCode(200)
  async borrarDatos(@Body() b: SignedRequestDto) {
    const sr = leerSignedRequest(b.signed_request, this.meta.secreto);
    const metaUsuarioId = usuarioDe(sr);
    if (!metaUsuarioId) return { error: 'signed_request inválido' };
    const conexiones = await this.conexiones.borrarDeUsuarioMeta(metaUsuarioId);
    const codigo = randomBytes(9).toString('base64url');
    await this.db.borradoDatos.create({ data: { codigo, metaUsuarioId, conexiones } });
    return { url: `${this.conexiones.base}/v1/meta/borrar-datos/estado?codigo=${codigo}`, confirmation_code: codigo };
  }

  @Get('borrar-datos/estado')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async estadoBorrado(@Query('codigo') codigo?: string) {
    const b = codigo ? await this.db.borradoDatos.findUnique({ where: { codigo } }) : null;
    if (!b) return pagina('Código no encontrado', 'No hay un pedido de borrado con ese código.', false);
    return pagina(
      'Datos borrados',
      `Tu pedido ${b.codigo} quedó hecho: borramos las conexiones de Meta y sus tokens.`,
      true,
    );
  }

  @Post('desautorizar')
  @HttpCode(200)
  async desautorizar(@Body() b: SignedRequestDto) {
    const sr = leerSignedRequest(b.signed_request, this.meta.secreto);
    const id = usuarioDe(sr);
    if (id) await this.conexiones.borrarDeUsuarioMeta(id);
    return { ok: true };
  }
}
