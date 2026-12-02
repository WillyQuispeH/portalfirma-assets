// Conexiones de Meta por corredora: qué autorizó, con qué token (cifrado) y qué cuentas quedan disponibles (activos).
//  · Facebook (Login for Business): páginas, su Instagram, Messenger, Lead Ads y publicar. Tokens de página sin vencimiento.
//  · WhatsApp (registro insertado): la WABA de la corredora y sus números; token de usuario de sistema de su empresa.
// Regla de oro: una cuenta de Meta (página, Instagram, WABA, número) pertenece a UNA sola corredora. Si otra ya la
// tiene activa, no se toma: se avisa. Así nunca se cruzan mensajes ni leads entre corredoras.
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Activo, type Conexion, type TipoActivo, type TipoConexion } from '@prisma/client';
import { randomBytes, randomInt } from 'crypto';
import type { Env } from '../config/env';
import { CifradoService } from '../comun/cifrado';
import { PrismaService } from '../prisma/prisma.service';
import { SalidaService } from '../eventos/salida';
import { ErrorMeta, MetaGraph, venceEn, type InfoToken } from '../meta/graph';

const PENDIENTE_MIN = 10;

/** permisos que se piden si no hay configuración de Login for Business (modo desarrollo) */
export const ALCANCES_FACEBOOK = [
  'business_management',
  'pages_show_list',
  'pages_manage_metadata',
  'pages_read_engagement',
  'pages_messaging',
  'pages_manage_posts',
  'pages_manage_ads',
  'leads_retrieval',
  'instagram_basic',
  'instagram_manage_messages',
  'instagram_content_publish',
];

/** lo que la app escucha de cada página */
const CAMPOS_PAGINA = 'messages,messaging_postbacks,message_echoes,leadgen';

/** errores de Meta que significan «el número ya estaba registrado» (no es falla) */
const YA_REGISTRADO = /already registered|ya.*registrad/i;

export interface ActivoNuevo {
  tipo: TipoActivo;
  externoId: string;
  nombre?: string | null;
  token?: string | null;
  datos?: Record<string, unknown>;
}

export interface ResultadoConexion {
  conexion: Conexion;
  guardados: Activo[];
  /** cuentas que ya tiene otra corredora y no se tomaron */
  enOtra: ActivoNuevo[];
}

const sinSecretos = (datos: unknown) => {
  const d = { ...((datos as Record<string, unknown>) ?? {}) };
  delete d.pinCif;
  return d;
};

@Injectable()
export class ConexionesService {
  private readonly log = new Logger('Conexiones');
  readonly base: string;
  readonly configFacebook?: string;
  readonly configWhatsapp?: string;
  readonly configWhatsappLogin?: string;

  constructor(
    private readonly db: PrismaService,
    private readonly cifrado: CifradoService,
    private readonly meta: MetaGraph,
    private readonly salida: SalidaService,
    config: ConfigService<Env, true>,
  ) {
    this.base = config.get('URL_PUBLICA', { infer: true });
    this.configFacebook = config.get('META_CONFIG_ID_FACEBOOK', { infer: true });
    this.configWhatsapp = config.get('META_CONFIG_ID_WHATSAPP', { infer: true });
    this.configWhatsappLogin = config.get('META_CONFIG_ID_WHATSAPP_LOGIN', { infer: true });
  }

  redirectFacebook = () => `${this.base}/v1/meta/callback`;

  /** qué se puede conectar en este servidor (la API lo usa para mostrar u ocultar los botones) */
  estado() {
    return {
      meta: this.meta.configurado,
      facebook: this.meta.configurado,
      whatsapp: this.meta.configurado && !!(this.configWhatsapp || this.configWhatsappLogin),
      version: this.meta.version,
    };
  }

  // ---------------------------------------------------------------- conectar
  async iniciar(o: { corredoraId: string; usuarioId?: string | null; tipo: TipoConexion }) {
    this.meta.exigirConfigurado();
    if (o.tipo === 'WHATSAPP' && !this.configWhatsapp && !this.configWhatsappLogin)
      throw new BadRequestException('Falta la configuración de WhatsApp (META_CONFIG_ID_WHATSAPP o META_CONFIG_ID_WHATSAPP_LOGIN).');
    await this.db.pendiente.deleteMany({ where: { expiraEn: { lt: new Date() } } });
    const state = randomBytes(24).toString('base64url');
    const expiraEn = new Date(Date.now() + PENDIENTE_MIN * 60_000);
    await this.db.pendiente.create({
      data: { state, corredoraId: o.corredoraId, usuarioId: o.usuarioId ?? null, tipo: o.tipo, expiraEn },
    });
    return {
      // con la configuración de inicio de sesión de WhatsApp se usa el login normal; si no, el registro insertado
      url:
        o.tipo === 'WHATSAPP'
          ? this.configWhatsappLogin
            ? this.urlFacebook(state, this.configWhatsappLogin)
            : `${this.base}/v1/meta/whatsapp?state=${state}`
          : this.urlFacebook(state),
      expiraEn,
    };
  }

  urlFacebook(state: string, configId = this.configFacebook) {
    const q = new URLSearchParams({
      client_id: this.meta.appId,
      redirect_uri: this.redirectFacebook(),
      state,
      response_type: 'code',
    });
    if (configId) {
      q.set('config_id', configId);
      q.set('override_default_response_type', 'true');
    } else q.set('scope', ALCANCES_FACEBOOK.join(','));
    return `${this.meta.dialogo}/${this.meta.version}/dialog/oauth?${q.toString()}`;
  }

  /** el «Conectar» pendiente de ese state (sin gastarlo), o null si no existe o venció */
  async pendiente(state: string | undefined, tipo: TipoConexion) {
    if (!state) return null;
    const p = await this.db.pendiente.findUnique({ where: { state } });
    return p && p.tipo === tipo && p.expiraEn > new Date() ? p : null;
  }

  /** gasta el state sea del tipo que sea (el callback del login sirve a Facebook y a WhatsApp) */
  async tomarPendienteCualquiera(state: string | undefined) {
    if (!state) return null;
    const p = await this.db.pendiente.delete({ where: { state } }).catch(() => null);
    return p && p.expiraEn > new Date() ? p : null;
  }

  /** gasta el state (se usa una sola vez) */
  async tomarPendiente(state: string | undefined, tipo: TipoConexion) {
    if (!state) return null;
    const p = await this.db.pendiente.delete({ where: { state } }).catch(() => null);
    return p && p.tipo === tipo && p.expiraEn > new Date() ? p : null;
  }

  /** Facebook: código → token largo → páginas e Instagram → se guardan y se suscriben a los webhooks */
  async conectarFacebook(p: { corredoraId: string; usuarioId: string | null }, codigo: string) {
    const corto = await this.meta.canjear(codigo, this.redirectFacebook());
    const token = await this.meta.alargar(corto.access_token);
    const info: InfoToken = await this.meta.depurar(token).catch(() => ({}));
    const yo = await this.meta.get<{ id: string; name?: string }>('me', token, { fields: 'id,name' });
    const paginas = await this.meta.todo<{
      id: string;
      name?: string;
      access_token?: string;
      tasks?: string[];
      instagram_business_account?: { id: string; username?: string; name?: string };
    }>('me/accounts', token, { fields: 'id,name,access_token,tasks,instagram_business_account{id,username,name}' });

    const activos: ActivoNuevo[] = [];
    for (const pg of paginas) {
      activos.push({
        tipo: 'PAGINA',
        externoId: pg.id,
        nombre: pg.name ?? null,
        token: pg.access_token ?? null,
        datos: { tareas: pg.tasks ?? [] },
      });
      const ig = pg.instagram_business_account;
      if (ig?.id)
        activos.push({
          tipo: 'INSTAGRAM',
          externoId: ig.id,
          nombre: ig.username ? `@${ig.username}` : (ig.name ?? null),
          // Instagram se maneja con el token de su página
          token: pg.access_token ?? null,
          datos: { paginaId: pg.id, usuario: ig.username ?? null },
        });
    }
    const r = await this.guardar({
      corredoraId: p.corredoraId,
      usuarioId: p.usuarioId,
      tipo: 'FACEBOOK',
      metaUsuarioId: yo.id,
      metaNombre: yo.name ?? null,
      token,
      expiraEn: venceEn(info),
      alcances: info.scopes ?? [],
      activos,
    });
    for (const a of r.guardados.filter((x) => x.tipo === 'PAGINA')) await this.suscribirPagina(a);
    await this.avisarCambio(r.conexion.corredoraId, r.conexion.id);
    return r;
  }

  /** WhatsApp: código del registro insertado → token del usuario de sistema → WABA y números → suscribir y registrar */
  async conectarWhatsapp(
    p: { corredoraId: string; usuarioId: string | null },
    o: { codigo: string; wabaId?: string; numeroId?: string; negocioId?: string; coexistencia?: boolean; pagina?: string },
  ) {
    // el código viene del SDK de JavaScript (ventana emergente) y Meta lo liga al redirect_uri del diálogo, que aquí no se conoce
    // con certeza: se prueban las formas posibles (un código rechazado no se gasta) y se deja en el log cuál sirvió
    const formas: (string | undefined)[] = [undefined, '', o.pagina?.split('#')[0], o.pagina?.split('?')[0], `${this.base}/v1/meta/whatsapp`, `${this.base}/`];
    let t: Awaited<ReturnType<MetaGraph['canjear']>> | null = null;
    let ultimo: unknown = null;
    const intentos: string[] = [];
    for (const [i, f] of [...new Set(formas)].entries()) {
      try {
        t = await this.meta.canjear(o.codigo, f);
        this.log.log(`código de WhatsApp canjeado con redirect_uri #${i} (${f === undefined ? 'omitido' : f === '' ? 'vacío' : f})`);
        break;
      } catch (e) {
        ultimo = e;
        intentos.push(`#${i} ${f === undefined ? 'sin redirect_uri' : f === '' ? 'redirect_uri vacío' : f}: ${(e as Error).message.slice(0, 90)}`);
        if (!/redirect_uri|verification code|URL|dominio|domain/i.test((e as Error).message)) throw e;
        this.log.warn(`canje con redirect_uri #${i} (${f === undefined ? 'omitido' : f === '' ? 'vacío' : f}): ${(e as Error).message}`);
      }
    }
    if (!t) throw new BadRequestException(`Meta rechazó el código con todas las formas probadas. ${intentos.join(' | ')}`);
    return this.guardarWhatsapp(p, t.access_token, o);
  }

  /**
   * WhatsApp con el inicio de sesión normal de Facebook (sin el registro insertado): la persona elige en el diálogo de Meta
   * una cuenta de WhatsApp Business que YA existe (con su número ya registrado en WhatsApp Manager). Sirve mientras la app
   * no tenga aprobada la revisión de proveedor de tecnología, que es lo que habilita el registro insertado.
   * Nunca registra números (ya lo están): solo lee la cuenta, guarda sus números y la suscribe a los webhooks.
   */
  async conectarWhatsappLogin(p: { corredoraId: string; usuarioId: string | null }, codigo: string) {
    const corto = await this.meta.canjear(codigo, this.redirectFacebook());
    const token = await this.meta.alargar(corto.access_token);
    return this.guardarWhatsapp(p, token, { registrar: false });
  }

  private async guardarWhatsapp(
    p: { corredoraId: string; usuarioId: string | null },
    token: string,
    o: { wabaId?: string; numeroId?: string; negocioId?: string; coexistencia?: boolean; registrar?: boolean },
  ) {
    const info: InfoToken = await this.meta.depurar(token).catch(() => ({}));
    const wabas = new Set<string>(o.wabaId ? [o.wabaId] : []);
    if (!wabas.size)
      for (const g of info.granular_scopes ?? [])
        if (g.scope === 'whatsapp_business_management') for (const id of g.target_ids ?? []) wabas.add(id);
    if (!wabas.size)
      throw new BadRequestException('Meta no entregó la cuenta de WhatsApp Business. Inténtalo de nuevo.');

    const activos: ActivoNuevo[] = [];
    for (const wabaId of wabas) {
      const w = await this.meta.get<{ id: string; name?: string; currency?: string; timezone_id?: string }>(
        wabaId,
        token,
        {
          fields: 'id,name,currency,timezone_id',
        },
      );
      activos.push({ tipo: 'WABA', externoId: w.id, nombre: w.name ?? null, datos: { moneda: w.currency ?? null } });
      const numeros = await this.meta.todo<{
        id: string;
        display_phone_number?: string;
        verified_name?: string;
        quality_rating?: string;
        platform_type?: string;
      }>(`${wabaId}/phone_numbers`, token, {
        fields: 'id,display_phone_number,verified_name,quality_rating,platform_type',
      });
      // se guardan todos los números de la WABA de la corredora; el elegido en el registro queda marcado como principal
      // (sin registro insertado no hay «elegido»: el primero de todos queda como principal y se puede cambiar después)
      for (const n of numeros) {
        const hayNumero = activos.some((x) => x.tipo === 'NUMERO');
        activos.push({
          tipo: 'NUMERO',
          externoId: n.id,
          nombre: n.verified_name ?? n.display_phone_number ?? null,
          datos: {
            wabaId,
            numero: n.display_phone_number ?? null,
            calidad: n.quality_rating ?? null,
            plataforma: n.platform_type ?? null,
            coexistencia: !!o.coexistencia,
            principal: o.registrar === false ? !hayNumero : !o.numeroId || n.id === o.numeroId,
          },
        });
      }
    }
    const r = await this.guardar({
      corredoraId: p.corredoraId,
      usuarioId: p.usuarioId,
      tipo: 'WHATSAPP',
      metaUsuarioId: info.user_id ?? null,
      metaNombre: null,
      negocioId: o.negocioId ?? null,
      token,
      expiraEn: venceEn(info),
      alcances: info.scopes ?? [],
      activos,
    });
    for (const a of r.guardados) {
      if (a.tipo === 'WABA') await this.suscribirWaba(a, token);
      // con coexistencia el número sigue en la app del celular: no se registra en la API de la nube
      // y solo se registra el número elegido en el registro (los demás de la WABA pueden estar en uso en otra parte)
      const principal = (a.datos as { principal?: boolean }).principal;
      if (a.tipo === 'NUMERO' && !o.coexistencia && o.registrar !== false && principal) await this.registrarNumero(a, token);
    }
    await this.avisarCambio(r.conexion.corredoraId, r.conexion.id);
    return r;
  }

  /**
   * Guarda una conexión y sus activos en una transacción. Un activo que ya es de OTRA corredora con conexión activa no
   * se toma (queda en `enOtra`); si es de la misma corredora, pasa a la conexión nueva.
   */
  async guardar(o: {
    corredoraId: string;
    usuarioId: string | null;
    tipo: TipoConexion;
    metaUsuarioId: string | null;
    metaNombre: string | null;
    negocioId?: string | null;
    token: string;
    expiraEn: Date | null;
    alcances: string[];
    activos: ActivoNuevo[];
  }): Promise<ResultadoConexion> {
    return this.db.$transaction(async (tx) => {
      const conexion = await tx.conexion.create({
        data: {
          corredoraId: o.corredoraId,
          usuarioId: o.usuarioId,
          tipo: o.tipo,
          metaUsuarioId: o.metaUsuarioId,
          metaNombre: o.metaNombre,
          negocioId: o.negocioId ?? null,
          tokenCif: this.cifrado.cifrar(o.token),
          expiraEn: o.expiraEn,
          alcances: o.alcances,
        },
      });
      const guardados: Activo[] = [];
      const enOtra: ActivoNuevo[] = [];
      for (const a of o.activos) {
        const previo = await tx.activo.findUnique({
          where: { tipo_externoId: { tipo: a.tipo, externoId: a.externoId } },
          include: { conexion: { select: { estado: true } } },
        });
        if (previo && previo.corredoraId !== o.corredoraId && previo.conexion.estado === 'ACTIVA') {
          enOtra.push(a);
          continue;
        }
        const datos = {
          conexionId: conexion.id,
          corredoraId: o.corredoraId,
          nombre: a.nombre ?? null,
          tokenCif: a.token ? this.cifrado.cifrar(a.token) : null,
          datos: { ...sinSecretos(previo?.datos), ...(a.datos ?? {}) } as Prisma.InputJsonValue,
          suscrito: false,
        };
        guardados.push(
          await tx.activo.upsert({
            where: { tipo_externoId: { tipo: a.tipo, externoId: a.externoId } },
            create: { tipo: a.tipo, externoId: a.externoId, ...datos },
            update: datos,
          }),
        );
      }
      // sin ninguna cuenta (todas eran de otra corredora o no había): no se guarda el token
      if (!guardados.length) {
        const vacia = await tx.conexion.update({
          where: { id: conexion.id },
          data: { estado: 'DESCONECTADA', tokenCif: '' },
        });
        return { conexion: vacia, guardados, enOtra };
      }
      // conexiones anteriores de la corredora que quedaron sin cuentas: ya no sirven
      await tx.conexion.updateMany({
        where: { corredoraId: o.corredoraId, tipo: o.tipo, id: { not: conexion.id }, activos: { none: {} } },
        data: { estado: 'DESCONECTADA', tokenCif: '' },
      });
      return { conexion, guardados, enOtra };
    });
  }

  private async anotar(a: Activo, cambios: { suscrito?: boolean; datos?: Record<string, unknown> }) {
    await this.db.activo.update({
      where: { id: a.id },
      data: {
        suscrito: cambios.suscrito,
        datos: { ...(a.datos as Record<string, unknown>), ...(cambios.datos ?? {}) } as Prisma.InputJsonValue,
      },
    });
  }

  private async suscribirPagina(a: Activo) {
    if (!a.tokenCif) return;
    try {
      await this.meta.post(`${a.externoId}/subscribed_apps`, this.cifrado.descifrar(a.tokenCif), undefined, {
        subscribed_fields: CAMPOS_PAGINA,
      });
      await this.anotar(a, { suscrito: true, datos: { errorSuscripcion: null } });
    } catch (e) {
      this.log.warn(`no se pudo suscribir la página ${a.externoId}: ${(e as Error).message}`);
      await this.anotar(a, { datos: { errorSuscripcion: (e as Error).message } });
    }
  }

  private async suscribirWaba(a: Activo, token: string) {
    try {
      await this.meta.post(`${a.externoId}/subscribed_apps`, token);
      await this.anotar(a, { suscrito: true, datos: { errorSuscripcion: null } });
    } catch (e) {
      this.log.warn(`no se pudo suscribir la WABA ${a.externoId}: ${(e as Error).message}`);
      await this.anotar(a, { datos: { errorSuscripcion: (e as Error).message } });
    }
  }

  /**
   * Elige cuál de los números de WhatsApp de la corredora usa Asset por defecto (desde el que se envía). Solo entre los de
   * su cuenta conectada; si el número elegido no está en coexistencia con la app del celular y aún no está registrado,
   * se registra en la API de la nube.
   */
  async elegirNumeroPrincipal(corredoraId: string, numeroId: string) {
    const numeros = await this.db.activo.findMany({
      where: { corredoraId, tipo: 'NUMERO', conexion: { estado: 'ACTIVA' } },
      include: { conexion: true },
    });
    const elegido = numeros.find((n) => n.externoId === numeroId);
    if (!elegido) throw new NotFoundException('Ese número no está conectado en esta corredora.');
    for (const n of numeros) {
      const principal = n.externoId === numeroId;
      if (((n.datos as { principal?: boolean }).principal ?? false) !== principal)
        await this.anotar(n, { datos: { principal } });
    }
    const d = elegido.datos as { coexistencia?: boolean; pinCif?: string };
    if (!d.coexistencia && !d.pinCif) await this.registrarNumero(elegido, await this.tokenDe(elegido));
    await this.avisarCambio(corredoraId, elegido.conexionId);
    return { ok: true };
  }

  /** registra el número en la API de la nube con un PIN de verificación en dos pasos propio (se guarda cifrado) */
  private async registrarNumero(a: Activo, token: string) {
    const pin = String(randomInt(0, 1_000_000)).padStart(6, '0');
    try {
      await this.meta.post(`${a.externoId}/register`, token, { messaging_product: 'whatsapp', pin });
      await this.anotar(a, { suscrito: true, datos: { pinCif: this.cifrado.cifrar(pin), errorRegistro: null } });
    } catch (e) {
      const ya = YA_REGISTRADO.test((e as Error).message);
      if (!ya) this.log.warn(`no se pudo registrar el número ${a.externoId}: ${(e as Error).message}`);
      await this.anotar(a, { suscrito: ya, datos: { errorRegistro: ya ? null : (e as Error).message } });
    }
  }

  // ---------------------------------------------------------------- ver, desconectar y vencer
  async listar(corredoraId: string) {
    const filas = await this.db.conexion.findMany({
      where: { corredoraId, estado: { not: 'DESCONECTADA' } },
      include: { activos: { orderBy: [{ tipo: 'asc' }, { nombre: 'asc' }] } },
      orderBy: { creadoEn: 'desc' },
    });
    return filas.map((c) => ({
      id: c.id,
      tipo: c.tipo,
      estado: c.estado,
      metaNombre: c.metaNombre,
      negocioId: c.negocioId,
      expiraEn: c.expiraEn,
      alcances: c.alcances,
      error: c.ultimoError,
      conectadoPor: c.usuarioId,
      creadoEn: c.creadoEn,
      activos: c.activos.map((a) => ({
        id: a.id,
        tipo: a.tipo,
        externoId: a.externoId,
        nombre: a.nombre,
        suscrito: a.suscrito,
        datos: sinSecretos(a.datos),
      })),
    }));
  }

  async desconectar(corredoraId: string, id: string) {
    const c = await this.db.conexion.findFirst({ where: { id, corredoraId }, include: { activos: true } });
    if (!c) throw new NotFoundException('Esa conexión no existe');
    // se deja de escuchar en Meta (si falla, igual se borra aquí: el webhook ya no encontrará de quién es)
    const tokenConexion = c.tokenCif ? this.cifrado.descifrar(c.tokenCif) : null;
    for (const a of c.activos) {
      const token = a.tokenCif ? this.cifrado.descifrar(a.tokenCif) : tokenConexion;
      if (!token || (a.tipo !== 'PAGINA' && a.tipo !== 'WABA')) continue;
      await this.meta.borrar(`${a.externoId}/subscribed_apps`, token).catch(() => undefined);
    }
    await this.db.$transaction([
      this.db.activo.deleteMany({ where: { conexionId: c.id } }),
      this.db.conexion.update({ where: { id: c.id }, data: { estado: 'DESCONECTADA', tokenCif: '' } }),
    ]);
    await this.avisarCambio(corredoraId, c.id);
    return { ok: true };
  }

  /** Meta rechazó el token: la conexión queda vencida y la API avisa para volver a conectar */
  async marcarVencida(conexionId: string, error: string) {
    const c = await this.db.conexion.update({
      where: { id: conexionId },
      data: { estado: 'VENCIDA', ultimoError: error.slice(0, 500) },
    });
    await this.avisarCambio(c.corredoraId, c.id);
  }

  /** token para operar con un activo (el suyo, o el de su conexión). Si Meta lo rechaza, usar `siVence`. */
  async tokenDe(a: Activo & { conexion?: Conexion }) {
    if (a.tokenCif) return this.cifrado.descifrar(a.tokenCif);
    const c = a.conexion ?? (await this.db.conexion.findUniqueOrThrow({ where: { id: a.conexionId } }));
    if (c.estado !== 'ACTIVA' || !c.tokenCif) throw new BadRequestException('La conexión con Meta no está activa.');
    return this.cifrado.descifrar(c.tokenCif);
  }

  async siVence<T>(a: Activo, accion: () => Promise<T>): Promise<T> {
    try {
      return await accion();
    } catch (e) {
      if (e instanceof ErrorMeta && e.tokenVencido) await this.marcarVencida(a.conexionId, e.message);
      throw e;
    }
  }

  /** borrado pedido por Meta (la persona quitó la app o pidió borrar sus datos): fuera sus conexiones y tokens */
  async borrarDeUsuarioMeta(metaUsuarioId: string) {
    const conexiones = await this.db.conexion.findMany({
      where: { metaUsuarioId },
      select: { id: true, corredoraId: true },
    });
    if (conexiones.length) {
      await this.db.conexion.deleteMany({ where: { id: { in: conexiones.map((c) => c.id) } } });
      for (const c of conexiones) await this.avisarCambio(c.corredoraId, c.id);
    }
    return conexiones.length;
  }

  private avisarCambio(corredoraId: string, conexionId: string) {
    return this.salida.encolar(corredoraId, 'conexion.actualizada', { conexionId });
  }
}
