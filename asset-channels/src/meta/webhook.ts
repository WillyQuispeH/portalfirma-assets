// Webhook único de Meta: GET /v1/meta/webhook (verificación) y POST /v1/meta/webhook (avisos).
// 1. Se verifica la firma X-Hub-Signature-256 con el secreto de la app (si no calza, 401 y no se guarda nada).
// 2. Se guarda tal cual (eventos_entrantes) y se responde 200 de inmediato: Meta reintenta si tardamos.
// 3. Después se procesa: cada aviso se reparte a la corredora dueña de la cuenta (activos) y queda en la bandeja de
//    salida para la API. Un aviso de una cuenta que no es de nadie se descarta. Lo que falle se reintenta en el ciclo.
// Meta puede mandar el mismo aviso dos veces: la API descarta repetidos por el id del mensaje o del lead.
import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Injectable,
  Logger,
  OnModuleInit,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import type { Request } from 'express';
import type { Env } from '../config/env';
import { firmaMetaValida } from '../comun/firmas';
import { PrismaService } from '../prisma/prisma.service';
import { ConexionesService } from '../conexiones/conexiones';
import { SalidaService } from '../eventos/salida';
import { MetaGraph } from './graph';
import { normalizarWebhook, type EventoNormalizado } from './normalizar';

const REPROCESO_LOTE = 20;
const REPROCESO_ESPERA_MS = 30_000;
const REPROCESO_HASTA_MS = 24 * 60 * 60_000;

@Injectable()
export class WebhookService implements OnModuleInit {
  private readonly log = new Logger('Webhook');

  constructor(
    private readonly db: PrismaService,
    private readonly meta: MetaGraph,
    private readonly conexiones: ConexionesService,
    private readonly salida: SalidaService,
  ) {}

  onModuleInit() {
    this.salida.antesDeEnviar = () => this.reprocesar();
  }

  async recibir(crudo: Buffer | undefined, firma: string | undefined) {
    if (!crudo?.length || !firmaMetaValida(crudo, firma, this.meta.secreto)) throw new UnauthorizedException();
    let cuerpo: Record<string, unknown>;
    try {
      cuerpo = JSON.parse(crudo.toString('utf8')) as Record<string, unknown>;
    } catch {
      return;
    }
    const ev = await this.db.eventoEntrante.create({
      data: { objeto: typeof cuerpo.object === 'string' ? cuerpo.object : '', cuerpo: cuerpo as Prisma.InputJsonValue },
    });
    setImmediate(() => void this.procesar(ev.id, cuerpo));
  }

  async procesar(id: string, cuerpo: Record<string, unknown>) {
    try {
      for (const n of normalizarWebhook(cuerpo)) await this.repartir(n);
      await this.db.eventoEntrante.update({ where: { id }, data: { procesadoEn: new Date(), error: null } });
    } catch (e) {
      this.log.error(`aviso ${id}: ${(e as Error).message}`);
      await this.db.eventoEntrante
        .update({ where: { id }, data: { error: (e as Error).message.slice(0, 500) } })
        .catch(() => undefined);
    }
  }

  private async repartir(n: EventoNormalizado) {
    const activo = await this.db.activo.findUnique({
      where: { tipo_externoId: { tipo: n.activo, externoId: n.externoId } },
      include: { conexion: true },
    });
    if (!activo || activo.conexion.estado === 'DESCONECTADA') {
      this.log.warn(`aviso de ${n.activo} ${n.externoId} sin corredora: se descarta`);
      return;
    }
    let datos: Record<string, unknown> = { ...n.datos, activoId: activo.id };
    if (n.tipo === 'lead.recibido') datos = { ...datos, ...(await this.detalleLead(activo, String(n.datos.leadId))) };
    // Messenger e Instagram solo traen el id de la persona: su nombre se pide a Meta (una vez, queda en memoria un buen rato)
    if (n.tipo === 'mensaje.recibido' && (n.datos.canal === 'messenger' || n.datos.canal === 'instagram') && n.datos.de)
      datos = { ...datos, ...(await this.perfilDe(activo, n.datos.canal, String(n.datos.de))) };
    await this.salida.encolar(activo.corredoraId, n.tipo, datos);
  }

  private readonly perfiles = new Map<string, { hasta: number; nombre: string | null; usuario: string | null }>();

  /** nombre (y @usuario en Instagram) de quien escribe, con el token de la página; si Meta no lo da, no se inventa nada */
  private async perfilDe(activo: Parameters<ConexionesService['tokenDe']>[0], canal: string, persona: string) {
    const llave = `${activo.externoId}:${persona}`;
    const hit = this.perfiles.get(llave);
    if (hit && hit.hasta > Date.now()) return { nombre: hit.nombre, usuario: hit.usuario };
    let nombre: string | null = null;
    let usuario: string | null = null;
    try {
      // Instagram: el token útil es el de la página a la que está vinculada la cuenta
      let a = activo;
      if (canal === 'instagram') {
        const paginaId = String(((activo.datos ?? {}) as Record<string, unknown>).paginaId ?? '');
        const pag = paginaId ? await this.db.activo.findUnique({ where: { tipo_externoId: { tipo: 'PAGINA', externoId: paginaId } }, include: { conexion: true } }) : null;
        if (pag && pag.corredoraId === activo.corredoraId) a = pag;
      }
      const token = await this.conexiones.tokenDe(a);
      // la consulta directa por el id (GET /<id>?fields=name) Meta la rechaza para Messenger: el nombre sale de las
      // conversaciones de la página (participants); en Instagram se prueba primero el perfil y luego lo mismo
      const deConversacion = async () => {
        const r = await this.meta.get<{ data?: { participants?: { data?: { id?: string; name?: string; username?: string }[] } }[] }>(
          `${a.externoId}/conversations`,
          token,
          { user_id: persona, fields: 'participants', ...(canal === 'instagram' ? { platform: 'instagram' } : {}) },
        );
        for (const c of r.data ?? [])
          for (const x of c.participants?.data ?? [])
            if (x.id === persona) return { name: x.name, username: x.username };
        return null;
      };
      let p: { name?: string; first_name?: string; last_name?: string; username?: string } | null = null;
      if (canal === 'instagram')
        p = await this.meta.get<{ name?: string; username?: string }>(persona, token, { fields: 'name,username' }).catch(() => null);
      if (!p?.name && !p?.username) p = await deConversacion().catch((e: Error) => { this.log.warn(`conversaciones de ${persona}: ${e.message}`); return null; });
      nombre = (p?.name || [p?.first_name, p?.last_name].filter(Boolean).join(' ') || '').trim() || null;
      usuario = p?.username ? String(p.username).replace(/^@/, '') : null;
    } catch (e) {
      this.log.warn(`perfil de ${persona} (${canal}): ${(e as Error).message}`);
    }
    this.perfiles.set(llave, { hasta: Date.now() + (nombre || usuario ? 6 * 3_600_000 : 10 * 60_000), nombre, usuario });
    return { nombre, usuario };
  }

  /** el webhook de Lead Ads solo trae el id: las respuestas del formulario se piden a Meta con el token de la página */
  private async detalleLead(activo: Parameters<ConexionesService['tokenDe']>[0], leadId: string) {
    try {
      const token = await this.conexiones.tokenDe(activo);
      const l = await this.conexiones.siVence(activo, () =>
        this.meta.get<{
          field_data?: { name: string; values?: string[] }[];
          ad_name?: string;
          campaign_name?: string;
          form_id?: string;
          platform?: string;
        }>(leadId, token, { fields: 'created_time,field_data,ad_name,campaign_name,form_id,platform' }),
      );
      return {
        campos: Object.fromEntries((l.field_data ?? []).map((f) => [f.name, (f.values ?? []).join(', ')])),
        // en el orden del formulario (en la base, las claves de un JSON se reordenan)
        respuestas: (l.field_data ?? []).map((f) => ({ campo: f.name, valor: (f.values ?? []).join(', ') })),
        anuncio: l.ad_name ?? null,
        campana: l.campaign_name ?? null,
        plataforma: l.platform ?? null,
      };
    } catch (e) {
      // igual se avisa el lead (sin sus datos): la API puede pedirlos después
      return { campos: null, errorDetalle: (e as Error).message };
    }
  }

  /**
   * Leads de los formularios de las páginas de la corredora, leídos directamente de Meta (GET /<form>/leads): sirve
   * cuando el aviso no llegó (p. ej. la app aún no está publicada y Meta no envía el webhook de prueba). Cada lead va a
   * la API como un «lead.recibido» normal; la API descarta los que ya tiene (por el id del lead).
   */
  async traerLeads(corredoraId: string, dias = 90) {
    const paginas = await this.db.activo.findMany({
      where: { corredoraId, tipo: 'PAGINA', conexion: { estado: 'ACTIVA' } },
      include: { conexion: true },
    });
    const desde = Math.floor((Date.now() - dias * 86_400_000) / 1000);
    let formularios = 0;
    let leads = 0;
    const errores: string[] = [];
    for (const pag of paginas) {
      try {
        const token = await this.conexiones.tokenDe(pag);
        const forms = await this.conexiones.siVence(pag, () =>
          this.meta.todo<{ id: string; name?: string }>(`${pag.externoId}/leadgen_forms`, token, { fields: 'id,name' }),
        );
        for (const f of forms) {
          formularios++;
          const filas = await this.meta.todo<{
            id: string;
            created_time?: string;
            field_data?: { name: string; values?: string[] }[];
            ad_id?: string;
            ad_name?: string;
            campaign_id?: string;
            campaign_name?: string;
            platform?: string;
          }>(`${f.id}/leads`, token, {
            fields: 'id,created_time,field_data,ad_id,ad_name,campaign_id,campaign_name,platform',
            filtering: JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: desde }]),
          });
          for (const l of filas.slice(0, 200)) {
            leads++;
            await this.salida.encolar(corredoraId, 'lead.recibido', {
              activoId: pag.id,
              leadId: String(l.id),
              formularioId: f.id,
              formulario: f.name ?? null,
              anuncioId: l.ad_id ?? null,
              campanaId: l.campaign_id ?? null,
              paginaId: pag.externoId,
              fecha: l.created_time ? new Date(l.created_time).toISOString() : new Date().toISOString(),
              campos: Object.fromEntries((l.field_data ?? []).map((x) => [x.name, (x.values ?? []).join(', ')])),
              respuestas: (l.field_data ?? []).map((x) => ({ campo: x.name, valor: (x.values ?? []).join(', ') })),
              anuncio: l.ad_name ?? null,
              campana: l.campaign_name ?? null,
              plataforma: l.platform ?? null,
              traido: true,
            });
          }
        }
      } catch (e) {
        this.log.warn(`leads de la página ${pag.externoId}: ${(e as Error).message}`);
        errores.push(`${pag.nombre ?? pag.externoId}: ${(e as Error).message}`);
      }
    }
    return { paginas: paginas.length, formularios, leads, errores };
  }

  /** avisos que quedaron sin procesar (el servicio se reinició o falló algo): se reintentan hasta por un día */
  async reprocesar() {
    const ahora = Date.now();
    const pendientes = await this.db.eventoEntrante.findMany({
      where: {
        procesadoEn: null,
        recibidoEn: { lt: new Date(ahora - REPROCESO_ESPERA_MS), gt: new Date(ahora - REPROCESO_HASTA_MS) },
      },
      orderBy: { recibidoEn: 'asc' },
      take: REPROCESO_LOTE,
    });
    for (const ev of pendientes) await this.procesar(ev.id, ev.cuerpo as Record<string, unknown>);
  }
}

@Controller('meta/webhook')
export class WebhookController {
  private readonly token?: string;

  constructor(
    private readonly webhook: WebhookService,
    config: ConfigService<Env, true>,
  ) {
    this.token = config.get('META_WEBHOOK_TOKEN', { infer: true });
  }

  @Get()
  @Header('Content-Type', 'text/plain; charset=utf-8')
  verificar(@Query() q: Record<string, string | undefined>) {
    if (q['hub.mode'] === 'subscribe' && this.token && q['hub.verify_token'] === this.token)
      return q['hub.challenge'] ?? '';
    throw new ForbiddenException();
  }

  @Post()
  @HttpCode(200)
  async recibir(@Req() req: Request) {
    await this.webhook.recibir(req.body as Buffer | undefined, req.header('x-hub-signature-256'));
    return 'EVENT_RECEIVED';
  }
}
