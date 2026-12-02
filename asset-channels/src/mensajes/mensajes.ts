// Enviar y administrar, siempre con las cuentas de la corredora que pide (rutas internas, solo la API):
//  · POST   /v1/interno/whatsapp/enviar                 texto, plantilla o archivo desde un número de la corredora;
//  · GET    /v1/interno/whatsapp/plantillas?corredoraId= plantillas de su cuenta de WhatsApp (WABA);
//  · POST   /v1/interno/whatsapp/plantillas              crear una plantilla (Meta la revisa);
//  · DELETE /v1/interno/whatsapp/plantillas/:nombre?corredoraId=
//  · GET    /v1/interno/whatsapp/media/:mediaId?corredoraId=  descargar un archivo recibido (el enlace de Meta vence en minutos);
//  · POST   /v1/interno/meta/enviar                      responder por Messenger o Instagram desde su página.
// Si Meta rechaza el envío, se responde 422 con un texto claro y el código de Meta (p. ej. 131047: pasaron 24 horas).
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Activo, Conexion, TipoActivo } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import type { Response } from 'express';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { ConexionesService } from '../conexiones/conexiones';
import { ClaveInternaGuard } from '../conexiones/interno';
import { ErrorMeta, MetaGraph } from '../meta/graph';

/** errores frecuentes de Meta → texto para la persona */
const ERRORES: Record<number, string> = {
  131047: 'Pasaron más de 24 horas desde el último mensaje del cliente: hay que usar una plantilla aprobada.',
  131026: 'Ese número no tiene WhatsApp o no puede recibir el mensaje.',
  131051: 'Ese tipo de mensaje no se puede enviar.',
  131052: 'No se pudo descargar el archivo del cliente.',
  131053: 'No se pudo subir el archivo: revisa el formato y el tamaño.',
  132000: 'La cantidad de datos no calza con la plantilla.',
  132001: 'La plantilla no existe o no está aprobada en ese idioma.',
  132015: 'La plantilla está pausada por baja calidad.',
  131056: 'Se enviaron demasiados mensajes seguidos a ese número: espera un momento.',
  130429: 'Se alcanzó el límite de envíos por segundo: inténtalo de nuevo.',
  10: 'Falta un permiso en la conexión con Meta: vuelve a conectar la cuenta.',
  200: 'Falta un permiso en la conexión con Meta: vuelve a conectar la cuenta.',
  551: 'Esa persona no está disponible en este momento.',
};

export function errorEnvio(e: unknown): never {
  if (e instanceof ErrorMeta) {
    const sub =
      e.subcodigo === 2018278
        ? 'Pasaron más de 24 horas desde el último mensaje: Meta no deja responder fuera de esa ventana.'
        : null;
    throw new UnprocessableEntityException({
      message: sub ?? ERRORES[e.codigo ?? -1] ?? `Meta no aceptó el envío: ${e.message}`,
      codigo: e.codigo ?? null,
    });
  }
  throw e;
}

/** número a formato de WhatsApp: solo dígitos; un celular chileno de 9 dígitos lleva 56 adelante */
export function numeroWhatsapp(t: string): string {
  const d = String(t ?? '').replace(/\D/g, '');
  if (d.length === 9 && d.startsWith('9')) return '56' + d;
  return d;
}

// ---------------------------------------------------------------- DTO
class MediaDto {
  @IsIn(['image', 'video', 'audio', 'document']) tipo!: 'image' | 'video' | 'audio' | 'document';
  @IsUrl({ protocols: ['https'], require_tld: false }) url!: string;
  @IsOptional() @IsString() @MaxLength(1024) texto?: string;
  @IsOptional() @IsString() @MaxLength(240) nombre?: string;
}

class PlantillaEnvioDto {
  @IsString() @Matches(/^[a-z0-9_]{1,512}$/) nombre!: string;
  @IsString() @MaxLength(15) idioma!: string;
  /** components de la API de WhatsApp (header/body/button con sus parámetros), tal cual */
  @IsOptional() @IsArray() componentes?: Record<string, unknown>[];
}

class EnviarWhatsappDto {
  @IsUUID() corredoraId!: string;
  /** phone_number_id; si no viene, el número principal de la corredora */
  @IsOptional() @IsString() @MaxLength(40) numeroId?: string;
  @IsString() @MaxLength(20) para!: string;
  @IsOptional() @IsString() @MaxLength(4096) texto?: string;
  @IsOptional() @ValidateNested() @Type(() => PlantillaEnvioDto) plantilla?: PlantillaEnvioDto;
  @IsOptional() @ValidateNested() @Type(() => MediaDto) media?: MediaDto;
  /** id (wamid) del mensaje al que se responde */
  @IsOptional() @IsString() @MaxLength(200) respondeA?: string;
}

class CrearPlantillaDto {
  @IsUUID() corredoraId!: string;
  @IsString() @Matches(/^[a-z0-9_]{1,512}$/, { message: 'solo minúsculas, números y _' }) nombre!: string;
  @IsString() @MaxLength(15) idioma!: string;
  @IsIn(['UTILITY', 'MARKETING', 'AUTHENTICATION']) categoria!: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  @IsArray() componentes!: Record<string, unknown>[];
}

class EnviarMetaDto {
  @IsUUID() corredoraId!: string;
  @IsIn(['messenger', 'instagram']) canal!: 'messenger' | 'instagram';
  /** id de la página (Messenger) o de la cuenta de Instagram que recibió el mensaje */
  @IsString() @MaxLength(40) cuentaId!: string;
  /** PSID / IGSID de la persona */
  @IsString() @MaxLength(80) para!: string;
  @IsOptional() @IsString() @MaxLength(2000) texto?: string;
  @IsOptional() @ValidateNested() @Type(() => MediaDto) media?: MediaDto;
}

type ActivoConConexion = Activo & { conexion: Conexion };

@Injectable()
export class MensajesService {
  private readonly prod: boolean;

  constructor(
    private readonly db: PrismaService,
    private readonly meta: MetaGraph,
    private readonly conexiones: ConexionesService,
    config: ConfigService<Env, true>,
  ) {
    this.prod = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  /** una cuenta de la corredora con su conexión activa (si no se indica cuál: la principal o la primera) */
  async activo(corredoraId: string, tipo: TipoActivo, externoId?: string): Promise<ActivoConConexion> {
    const filas = await this.db.activo.findMany({
      where: { corredoraId, tipo, ...(externoId ? { externoId } : {}), conexion: { estado: 'ACTIVA' } },
      include: { conexion: true },
      orderBy: { creadoEn: 'asc' },
    });
    const a = filas.find((f) => (f.datos as { principal?: boolean }).principal) ?? filas[0];
    if (!a) {
      const que = {
        NUMERO: 'número de WhatsApp',
        WABA: 'cuenta de WhatsApp',
        PAGINA: 'página de Facebook',
        INSTAGRAM: 'cuenta de Instagram',
      }[tipo];
      throw new NotFoundException(`La corredora no tiene ${que} conectado${tipo === 'PAGINA' ? 'a' : ''}.`);
    }
    return a;
  }

  private async llamar<T>(a: ActivoConConexion, f: (token: string) => Promise<T>): Promise<T> {
    const token = await this.conexiones.tokenDe(a);
    try {
      return await this.conexiones.siVence(a, () => f(token));
    } catch (e) {
      errorEnvio(e);
    }
  }

  // ---------------------------------------------------------------- WhatsApp
  async enviarWhatsapp(b: EnviarWhatsappDto) {
    const tipos = [b.texto, b.plantilla, b.media].filter((x) => x !== undefined).length;
    if (tipos !== 1) throw new BadRequestException('Manda una sola cosa: texto, plantilla o media.');
    const para = numeroWhatsapp(b.para);
    if (para.length < 8) throw new BadRequestException('El número no es válido.');
    const n = await this.activo(b.corredoraId, 'NUMERO', b.numeroId);
    const cuerpo: Record<string, unknown> = { messaging_product: 'whatsapp', recipient_type: 'individual', to: para };
    if (b.respondeA) cuerpo.context = { message_id: b.respondeA };
    if (b.texto !== undefined) Object.assign(cuerpo, { type: 'text', text: { body: b.texto, preview_url: true } });
    else if (b.plantilla)
      Object.assign(cuerpo, {
        type: 'template',
        template: {
          name: b.plantilla.nombre,
          language: { code: b.plantilla.idioma },
          components: b.plantilla.componentes ?? [],
        },
      });
    else if (b.media) {
      const m = b.media;
      const media: Record<string, unknown> = { link: m.url };
      if (m.texto && m.tipo !== 'audio') media.caption = m.texto;
      if (m.nombre && m.tipo === 'document') media.filename = m.nombre;
      Object.assign(cuerpo, { type: m.tipo, [m.tipo]: media });
    }
    const r = await this.llamar(n, (t) =>
      this.meta.post<{ messages?: { id: string; message_status?: string }[]; contacts?: { wa_id?: string }[] }>(
        `${n.externoId}/messages`,
        t,
        cuerpo,
      ),
    );
    return { id: r.messages?.[0]?.id ?? null, para: r.contacts?.[0]?.wa_id ?? para, numeroId: n.externoId };
  }

  async plantillas(corredoraId: string) {
    const w = await this.activo(corredoraId, 'WABA');
    const filas = await this.llamar(w, (t) =>
      this.meta.todo<{
        id: string;
        name: string;
        status: string;
        language: string;
        category: string;
        components?: unknown[];
        rejected_reason?: string;
      }>(`${w.externoId}/message_templates`, t, {
        fields: 'id,name,status,language,category,components,rejected_reason',
      }),
    );
    return filas.map((p) => ({
      id: p.id,
      nombre: p.name,
      estado: p.status,
      idioma: p.language,
      categoria: p.category,
      componentes: p.components ?? [],
      motivoRechazo: p.rejected_reason && p.rejected_reason !== 'NONE' ? p.rejected_reason : null,
    }));
  }

  async crearPlantilla(b: CrearPlantillaDto) {
    const w = await this.activo(b.corredoraId, 'WABA');
    const r = await this.llamar(w, (t) =>
      this.meta.post<{ id: string; status: string; category?: string }>(`${w.externoId}/message_templates`, t, {
        name: b.nombre,
        language: b.idioma,
        category: b.categoria,
        components: b.componentes,
      }),
    );
    return { id: r.id, estado: r.status, categoria: r.category ?? b.categoria };
  }

  async borrarPlantilla(corredoraId: string, nombre: string) {
    if (!/^[a-z0-9_]{1,512}$/.test(nombre)) throw new BadRequestException('Nombre de plantilla inválido.');
    const w = await this.activo(corredoraId, 'WABA');
    await this.llamar(w, (t) => this.meta.borrar(`${w.externoId}/message_templates`, t, { name: nombre }));
    return { ok: true };
  }

  /** dónde puede estar un archivo de WhatsApp (el enlace lo da Meta; igual no se sigue cualquier dirección) */
  private hostPermitido(u: string) {
    if (!this.prod) return true;
    const h = new URL(u).hostname;
    return /(^|\.)(fbsbx\.com|facebook\.com|whatsapp\.net|fbcdn\.net)$/.test(h);
  }

  async media(corredoraId: string, mediaId: string, res: Response) {
    if (!/^\d{5,30}$/.test(mediaId)) throw new BadRequestException('Id de archivo inválido.');
    const n = await this.activo(corredoraId, 'NUMERO');
    const token = await this.conexiones.tokenDe(n);
    const info = await this.llamar(n, () =>
      this.meta.get<{ url: string; mime_type?: string; file_size?: number }>(mediaId, token),
    );
    if (!info.url || !this.hostPermitido(info.url)) throw new BadRequestException('Meta no entregó el archivo.');
    const r = await fetch(info.url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok)
      throw new UnprocessableEntityException({ message: 'No se pudo descargar el archivo de Meta.', codigo: r.status });
    const datos = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', info.mime_type || r.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('Content-Length', String(datos.length));
    res.setHeader('Cache-Control', 'no-store');
    res.end(datos);
  }

  // ---------------------------------------------------------------- Messenger e Instagram
  async enviarMeta(b: EnviarMetaDto) {
    if ((b.texto === undefined) === (b.media === undefined))
      throw new BadRequestException('Manda texto o media (uno de los dos).');
    // Instagram se responde desde su página (con el token de la página)
    let pagina: ActivoConConexion;
    if (b.canal === 'instagram') {
      const ig = await this.activo(b.corredoraId, 'INSTAGRAM', b.cuentaId);
      const paginaId = (ig.datos as { paginaId?: string }).paginaId;
      if (!paginaId)
        throw new NotFoundException('No se sabe de qué página es esa cuenta de Instagram: vuelve a conectar Facebook.');
      pagina = await this.activo(b.corredoraId, 'PAGINA', paginaId);
    } else pagina = await this.activo(b.corredoraId, 'PAGINA', b.cuentaId);
    const message =
      b.texto !== undefined
        ? { text: b.texto }
        : {
            attachment: {
              type: b.media!.tipo === 'document' ? 'file' : b.media!.tipo,
              payload: { url: b.media!.url, is_reusable: false },
            },
          };
    const r = await this.llamar(pagina, (t) =>
      this.meta.post<{ message_id?: string; recipient_id?: string }>(`${pagina.externoId}/messages`, t, {
        recipient: { id: b.para },
        messaging_type: 'RESPONSE',
        message,
      }),
    );
    return { id: r.message_id ?? null, para: r.recipient_id ?? b.para };
  }
}

@UseGuards(ClaveInternaGuard)
@Controller('interno')
export class MensajesController {
  constructor(private readonly s: MensajesService) {}

  @Post('whatsapp/enviar')
  enviarWhatsapp(@Body() b: EnviarWhatsappDto) {
    return this.s.enviarWhatsapp(b);
  }

  @Get('whatsapp/plantillas')
  plantillas(@Query('corredoraId', ParseUUIDPipe) corredoraId: string) {
    return this.s.plantillas(corredoraId);
  }

  @Post('whatsapp/plantillas')
  crearPlantilla(@Body() b: CrearPlantillaDto) {
    return this.s.crearPlantilla(b);
  }

  @Delete('whatsapp/plantillas/:nombre')
  borrarPlantilla(@Param('nombre') nombre: string, @Query('corredoraId', ParseUUIDPipe) corredoraId: string) {
    return this.s.borrarPlantilla(corredoraId, nombre);
  }

  @Get('whatsapp/media/:mediaId')
  media(
    @Param('mediaId') mediaId: string,
    @Query('corredoraId', ParseUUIDPipe) corredoraId: string,
    @Res() res: Response,
  ) {
    return this.s.media(corredoraId, mediaId, res);
  }

  @Post('meta/enviar')
  enviarMeta(@Body() b: EnviarMetaDto) {
    return this.s.enviarMeta(b);
  }
}
