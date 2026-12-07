// Revisión notarial: el corredor manda un documento a una notaría con un link (asset-notary, notary-asset.portalfirma.cl/<token>).
// La notaría ve el PDF, baja el Word, sube su versión (Word o PDF) o aprueba sin cambios. Cada versión guarda Word y PDF en R2
// (c/<corredora>/notaria/<revisión>/…); la conversión la hace Adobe (adobe-pdf.ts). El corredor marca la versión FINAL y la
// envía a firmar con el envío de siempre (el PDF final va como «pdf propio» del documento o por /firmas-envio/pdf).
// El link no tiene cuenta ni código (decisión del usuario, 2026-12-07): un token de 32 bytes que vence a los DIAS_LINK días y se
// puede anular o cambiar; en la base solo queda su sha256.
//
// Corredor (con sesión) — /v1/revisiones-notariales:
//  · POST   /                          { negocioId?, propiedadId?, documento, titulo, notaria, archivo (base64 PDF o Word), nombre }
//  · GET    /?negocioId=               las revisiones del negocio (o de la corredora) con sus versiones
//  · GET    /:id                       una revisión
//  · POST   /:id/version               { archivo, nombre, comentario? }: el corredor sube una versión nueva
//  · POST   /:id/final                 { n? }: marca la versión final (la última si no viene) y cierra la revisión
//  · POST   /:id/reabrir               vuelve a abrirla (si aún no se envió a firmar lo final)
//  · POST   /:id/anular                el link deja de servir
//  · POST   /:id/nuevo-link            un link nuevo (el anterior deja de servir); también renueva el vencimiento
//  · GET    /:id/versiones/:n/:tipo    { url, nombre } descarga firmada (5 min) del pdf o docx
//  · GET    /:id/final/pdf             { pdf (base64), nombre, sha256 }: el PDF final, para enviarlo a firmar
// Notaría (sin sesión, solo el token) — /v1/notary/:token:
//  · GET    /                          el documento: título, corredora, corredor, estado y versiones
//  · GET    /versiones/:n/:tipo        { url, nombre } descarga firmada del pdf o docx
//  · GET    /versiones/:n/ver          el PDF mismo (inline), para mostrarlo en la página
//  · POST   /version                   { archivo, nombre, comentario?, autor? }: sube su versión
//  · POST   /aprobar                   { comentario?, autor? }: aprueba la última versión sin cambios
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  GoneException,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  ServiceUnavailableException,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { RevisionNotarial, RevisionVersion } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { AlmacenamientoService } from '../archivos/almacenamiento.service';
import { ActividadService, type NuevaActividad } from '../comun/actividad.service';
import { buscarVisible } from '../comun/asignados';
import { ZodPipe } from '../comun/zod.pipe';
import { Publico, UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { EjecutivoService } from '../whatsapp/ejecutivo';
import { CifradoService } from '../conexiones/cifrado';
import type { Env } from '../config/env';
import { AdobePdfService, MIME_DOCX, MIME_PDF } from './adobe-pdf';

/** días que sirve un link (se renueva con «nuevo link») */
export const DIAS_LINK = 30;
const MAX_BYTES = 20 * 1024 * 1024;
export const DOCUMENTOS = [
  'mandato_venta',
  'mandato_arriendo',
  'carta_oferta',
  'promesa',
  'contrato_arriendo',
  'escritura',
  'acta_entrega',
  'otro',
] as const;

const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const sinExt = (n: string) => n.replace(/\.(pdf|docx?)$/i, '').trim() || 'Documento';

/** qué es el archivo por sus primeros bytes: un PDF o un Word moderno (.docx, que es un zip) */
function tipoArchivo(b: Buffer): 'pdf' | 'docx' {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (b[0] === 0x50 && b[1] === 0x4b && b.includes(Buffer.from('word/'))) return 'docx';
  if (b[0] === 0xd0 && b[1] === 0xcf)
    throw new BadRequestException(
      'Es un Word antiguo (.doc): guárdalo como .docx (Word › Guardar como) y vuelve a subirlo.',
    );
  throw new BadRequestException('Sube el documento en Word (.docx) o en PDF.');
}

function leerArchivo(b64: string): Buffer {
  const b = Buffer.from(b64, 'base64');
  if (b.length < 100) throw new BadRequestException('El archivo está vacío.');
  if (b.length > MAX_BYTES) throw new BadRequestException('El archivo supera los 20 MB.');
  return b;
}

// ---------------------------------------------------------------- esquemas
const archivo = z.string().min(100).max(28_000_000);
const nombre = z.string().trim().min(1).max(200);
const comentario = z.string().trim().max(2000).optional();
const crearEsquema = z.object({
  negocioId: z.string().trim().min(1).max(80).optional(),
  propiedadId: z.uuid().optional(),
  documento: z.enum(DOCUMENTOS).default('otro'),
  titulo: z.string().trim().min(1).max(160),
  notaria: z.object({
    nombre: z.string().trim().min(1).max(160),
    correo: z.union([z.literal(''), z.email('el correo de la notaría no es válido')]).optional(),
    telefono: z.string().trim().max(40).optional(),
  }),
  archivo,
  nombre,
  comentario,
});
const versionEsquema = z.object({ archivo, nombre, comentario });
const finalEsquema = z.object({ n: z.coerce.number().int().min(1).optional() });
const listarEsquema = z.object({ negocioId: z.string().trim().max(80).optional() });
const notariaVersionEsquema = z.object({ archivo, nombre, comentario, autor: z.string().trim().max(120).optional() });
const aprobarEsquema = z.object({ comentario, autor: z.string().trim().max(120).optional() });
const tipoP = z.enum(['pdf', 'docx']);

type ConVersiones = RevisionNotarial & { versiones: RevisionVersion[] };

const versionSalida = (v: RevisionVersion) => ({
  n: v.n,
  autor: v.autor,
  autorNombre: v.autorNombre,
  comentario: v.comentario,
  nombre: v.nombre,
  tieneWord: !!v.docxClave,
  sha256: v.pdfSha256,
  creadoEn: v.creadoEn,
});

@Injectable()
export class RevisionNotarialService {
  constructor(
    private readonly db: PrismaService,
    private readonly r2: AlmacenamientoService,
    private readonly adobe: AdobePdfService,
    private readonly actividad: ActividadService,
    private readonly ejecutivo: EjecutivoService,
    private readonly config: ConfigService<Env, true>,
    private readonly cifrado: CifradoService,
  ) {}

  private link(token: string) {
    return `${this.config.get('NOTARY_URL_PUBLICA', { infer: true })}/${token}`;
  }

  private linkGuardado(cifrado: string) {
    try {
      return this.link(this.cifrado.descifrar(cifrado));
    } catch {
      return null;
    }
  }

  private nuevoToken() {
    const token = randomBytes(32).toString('base64url');
    return {
      token,
      tokenHash: sha256(token),
      tokenCifrado: this.cifrado.cifrar(token),
      expiraEn: new Date(Date.now() + DIAS_LINK * 864e5),
    };
  }

  private salida(r: ConVersiones) {
    const vs = [...r.versiones].sort((a, b) => a.n - b.n);
    return {
      id: r.id,
      negocioId: r.negocioId,
      propiedadId: r.propiedadId,
      documento: r.documento,
      titulo: r.titulo,
      estado: r.estado,
      vencido: r.expiraEn < new Date(),
      /** el link vigente para copiarlo otra vez (solo el corredor lo ve; anulada, no hay) */
      link: r.tokenCifrado && r.estado !== 'anulada' ? this.linkGuardado(r.tokenCifrado) : null,
      notaria: { nombre: r.notariaNombre, correo: r.notariaCorreo, telefono: r.notariaTelefono },
      expiraEn: r.expiraEn,
      versionFinal: r.versionFinal,
      aprobadaNotaria: r.aprobadaNotaria,
      vistoNotariaEn: r.vistoNotariaEn,
      creadoPorId: r.creadoPorId,
      creadoEn: r.creadoEn,
      actualizadoEn: r.actualizadoEn,
      versiones: vs.map(versionSalida),
    };
  }

  /**
   * Guarda una versión: convierte lo que falte (Word → PDF o PDF → Word) y sube los dos a R2. Con Word, el PDF sale del Word;
   * con PDF, el Word se saca del PDF (Adobe). Devuelve lo que va en la fila (sin guardarla).
   */
  private async prepararVersion(corredoraId: string, revisionId: string, n: number, b: Buffer, nombreArchivo: string) {
    if (!this.adobe.disponible()) throw new ServiceUnavailableException('La revisión notarial no está configurada.');
    const tipo = tipoArchivo(b);
    const pdf = tipo === 'pdf' ? b : await this.adobe.aPdf(b);
    const docx = tipo === 'docx' ? b : await this.adobe.aWord(b);
    const base = `c/${corredoraId}/notaria/${revisionId}/v${n}-${randomUUID()}`;
    await this.r2.subir(`${base}.pdf`, pdf, MIME_PDF);
    await this.r2.subir(`${base}.docx`, docx, MIME_DOCX);
    return {
      pdfClave: `${base}.pdf`,
      docxClave: `${base}.docx`,
      pdfSha256: sha256(pdf),
      nombre: sinExt(nombreArchivo),
    };
  }

  /** la revisión, si el usuario la puede ver: la de un negocio la ve quien ve el negocio; la suelta, quien la creó o un admin */
  private async visible(u: UsuarioToken, id: string): Promise<ConVersiones> {
    const r = await this.db.revisionNotarial.findFirst({
      where: { id, corredoraId: u.corredoraId },
      include: { versiones: true },
    });
    if (!r) throw new NotFoundException('La revisión no existe.');
    if (r.negocioId) await buscarVisible(this.db.negocio, u, r.negocioId, 'El negocio');
    else if (u.rol !== 'ADMIN' && r.creadoPorId !== u.sub)
      throw new ForbiddenException('La revisión es de otro corredor.');
    return r;
  }

  private anotar(u: { corredoraId: string; sub?: string | null }, r: RevisionNotarial, texto: string) {
    const l: NuevaActividad[] = [];
    if (r.negocioId)
      l.push({
        corredoraId: u.corredoraId,
        entidadTipo: 'negocio',
        entidadId: r.negocioId,
        texto,
        tipo: 'notaria',
        usuarioId: u.sub ?? null,
      });
    if (r.propiedadId)
      l.push({
        corredoraId: u.corredoraId,
        entidadTipo: 'propiedad',
        entidadId: r.propiedadId,
        texto,
        tipo: 'notaria',
        usuarioId: u.sub ?? null,
      });
    return l.length ? this.actividad.registrar(l).catch(() => null) : null;
  }

  // ---------------------------------------------------------------- corredor

  async crear(u: UsuarioToken, o: z.infer<typeof crearEsquema>) {
    let propiedadId = o.propiedadId ?? null;
    if (o.negocioId) {
      const n = await buscarVisible(this.db.negocio, u, o.negocioId, 'El negocio');
      propiedadId = n.propiedadId ?? propiedadId;
    }
    if (propiedadId) {
      const p = await this.db.propiedad.findFirst({
        where: { id: propiedadId, corredoraId: u.corredoraId, eliminadoEn: null },
      });
      if (!p) throw new NotFoundException('La propiedad no existe.');
    }
    const b = leerArchivo(o.archivo);
    const id = randomUUID();
    const v = await this.prepararVersion(u.corredoraId, id, 1, b, o.nombre);
    const yo = await this.db.usuario.findUnique({ where: { id: u.sub }, select: { nombre: true } });
    const t = this.nuevoToken();
    const r = await this.db.revisionNotarial.create({
      data: {
        id,
        corredoraId: u.corredoraId,
        negocioId: o.negocioId ?? null,
        propiedadId,
        documento: o.documento,
        titulo: o.titulo,
        notariaNombre: o.notaria.nombre,
        notariaCorreo: o.notaria.correo || null,
        notariaTelefono: o.notaria.telefono || null,
        tokenHash: t.tokenHash,
        tokenCifrado: t.tokenCifrado,
        expiraEn: t.expiraEn,
        creadoPorId: u.sub,
        versiones: {
          create: { n: 1, autor: 'corredor', autorNombre: yo?.nombre ?? '', comentario: o.comentario || null, ...v },
        },
      },
      include: { versiones: true },
    });
    await this.anotar(u, r, `«${r.titulo}» enviado a revisión de ${r.notariaNombre}`);
    return { revision: this.salida(r), link: this.link(t.token) };
  }

  async listar(u: UsuarioToken, f: z.infer<typeof listarEsquema>) {
    if (f.negocioId) await buscarVisible(this.db.negocio, u, f.negocioId, 'El negocio');
    const l = await this.db.revisionNotarial.findMany({
      where: {
        corredoraId: u.corredoraId,
        ...(f.negocioId ? { negocioId: f.negocioId } : u.rol === 'ADMIN' ? {} : { creadoPorId: u.sub }),
      },
      include: { versiones: true },
      orderBy: { actualizadoEn: 'desc' },
      take: 200,
    });
    return { revisiones: l.map((r) => this.salida(r)) };
  }

  async ver(u: UsuarioToken, id: string) {
    return this.salida(await this.visible(u, id));
  }

  async versionCorredor(u: UsuarioToken, id: string, o: z.infer<typeof versionEsquema>) {
    const r = await this.visible(u, id);
    if (r.estado !== 'abierta')
      throw new ConflictException('La revisión está cerrada: reábrela para subir otra versión.');
    const yo = await this.db.usuario.findUnique({ where: { id: u.sub }, select: { nombre: true } });
    const n = Math.max(0, ...r.versiones.map((x) => x.n)) + 1;
    const v = await this.prepararVersion(u.corredoraId, r.id, n, leerArchivo(o.archivo), o.nombre);
    await this.db.revisionVersion.create({
      data: {
        revisionId: r.id,
        n,
        autor: 'corredor',
        autorNombre: yo?.nombre ?? '',
        comentario: o.comentario || null,
        ...v,
      },
    });
    await this.db.revisionNotarial.update({ where: { id: r.id }, data: { aprobadaNotaria: null } });
    await this.anotar(u, r, `Versión ${n} de «${r.titulo}» subida para ${r.notariaNombre}`);
    return this.ver(u, id);
  }

  async final(u: UsuarioToken, id: string, o: z.infer<typeof finalEsquema>) {
    const r = await this.visible(u, id);
    if (r.estado === 'anulada') throw new ConflictException('La revisión está anulada.');
    const ultima = Math.max(0, ...r.versiones.map((x) => x.n));
    const n = o.n ?? ultima;
    if (!r.versiones.some((x) => x.n === n)) throw new BadRequestException(`No existe la versión ${n}.`);
    await this.db.revisionNotarial.update({ where: { id: r.id }, data: { estado: 'final', versionFinal: n } });
    await this.anotar(u, r, `Versión ${n} de «${r.titulo}» marcada como final`);
    return this.ver(u, id);
  }

  async reabrir(u: UsuarioToken, id: string) {
    const r = await this.visible(u, id);
    if (r.estado !== 'final') throw new ConflictException('Solo se reabre una revisión con versión final.');
    await this.db.revisionNotarial.update({ where: { id: r.id }, data: { estado: 'abierta', versionFinal: null } });
    await this.anotar(u, r, `Revisión de «${r.titulo}» reabierta`);
    return this.ver(u, id);
  }

  async anular(u: UsuarioToken, id: string) {
    const r = await this.visible(u, id);
    await this.db.revisionNotarial.update({ where: { id: r.id }, data: { estado: 'anulada' } });
    await this.anotar(u, r, `Revisión de «${r.titulo}» anulada: el link ya no sirve`);
    return this.ver(u, id);
  }

  async nuevoLink(u: UsuarioToken, id: string) {
    const r = await this.visible(u, id);
    if (r.estado === 'anulada') throw new ConflictException('La revisión está anulada.');
    const t = this.nuevoToken();
    await this.db.revisionNotarial.update({
      where: { id: r.id },
      data: { tokenHash: t.tokenHash, tokenCifrado: t.tokenCifrado, expiraEn: t.expiraEn },
    });
    return { revision: await this.ver(u, id), link: this.link(t.token) };
  }

  private async descarga(r: ConVersiones, n: number, tipo: 'pdf' | 'docx') {
    const v = r.versiones.find((x) => x.n === n);
    if (!v) throw new NotFoundException(`No existe la versión ${n}.`);
    const clave = tipo === 'pdf' ? v.pdfClave : v.docxClave;
    if (!clave) throw new NotFoundException('Esa versión no tiene Word.');
    const nombreArchivo = `${v.nombre} (v${n}).${tipo}`;
    return { url: await this.r2.urlDescarga(clave, nombreArchivo), nombre: nombreArchivo };
  }

  async descargaCorredor(u: UsuarioToken, id: string, n: number, tipo: 'pdf' | 'docx') {
    return this.descarga(await this.visible(u, id), n, tipo);
  }

  /** el PDF final (bytes en base64), para enviarlo a firmar con el envío del documento */
  async pdfFinal(u: UsuarioToken, id: string) {
    const r = await this.visible(u, id);
    if (r.estado !== 'final' || !r.versionFinal) throw new ConflictException('Primero marca cuál versión es la final.');
    const v = r.versiones.find((x) => x.n === r.versionFinal)!;
    const pdf = await this.r2.bajar(v.pdfClave);
    if (sha256(pdf) !== v.pdfSha256)
      throw new ConflictException('El PDF final no coincide con su huella: vuelve a subir la versión.');
    return { pdf: pdf.toString('base64'), nombre: `${v.nombre}.pdf`, sha256: v.pdfSha256, n: v.n };
  }

  // ---------------------------------------------------------------- notaría (por el token)

  /** la revisión del token: anulada o vencida no sirve */
  private async delToken(token: string): Promise<ConVersiones> {
    if (!/^[\w-]{40,60}$/.test(token)) throw new NotFoundException('Este link no es válido.');
    const r = await this.db.revisionNotarial.findUnique({
      where: { tokenHash: sha256(token) },
      include: { versiones: true },
    });
    if (!r) throw new NotFoundException('Este link no es válido o fue reemplazado por uno nuevo.');
    if (r.estado === 'anulada') throw new GoneException('Esta revisión fue anulada por el corredor.');
    if (r.expiraEn < new Date()) throw new GoneException('Este link venció. Pídele uno nuevo al corredor.');
    return r;
  }

  async verNotaria(token: string) {
    const r = await this.delToken(token);
    if (!r.vistoNotariaEn)
      await this.db.revisionNotarial.update({ where: { id: r.id }, data: { vistoNotariaEn: new Date() } });
    const [c, yo] = await Promise.all([
      this.db.corredora.findUnique({ where: { id: r.corredoraId }, select: { nombre: true } }),
      this.db.usuario.findUnique({ where: { id: r.creadoPorId }, select: { nombre: true, email: true } }),
    ]);
    const s = this.salida(r);
    return {
      titulo: s.titulo,
      documento: s.documento,
      estado: s.estado,
      corredora: c?.nombre ?? '',
      corredor: { nombre: yo?.nombre ?? '', email: yo?.email ?? '' },
      notaria: s.notaria.nombre,
      expiraEn: s.expiraEn,
      versionFinal: s.versionFinal,
      aprobadaNotaria: s.aprobadaNotaria,
      versiones: s.versiones.map((v) => ({ ...v, sha256: undefined })),
    };
  }

  async descargaNotaria(token: string, n: number, tipo: 'pdf' | 'docx') {
    return this.descarga(await this.delToken(token), n, tipo);
  }

  /** el PDF de una versión, para verlo en asset-notary (pasa por el mismo origen: sin URL de R2 en el visor) */
  async pdfNotaria(token: string, n: number) {
    const r = await this.delToken(token);
    const v = r.versiones.find((x) => x.n === n);
    if (!v) throw new NotFoundException(`No existe la versión ${n}.`);
    return { pdf: await this.r2.bajar(v.pdfClave), nombre: `${v.nombre} (v${n}).pdf` };
  }

  private async avisar(r: RevisionNotarial, texto: string) {
    await this.ejecutivo.avisarResponsables(r.corredoraId, r.creadoPorId, texto, null).catch(() => null);
  }

  async versionNotaria(token: string, o: z.infer<typeof notariaVersionEsquema>) {
    const r = await this.delToken(token);
    if (r.estado !== 'abierta')
      throw new ConflictException('El corredor ya cerró esta revisión: no se pueden subir más versiones.');
    const n = Math.max(0, ...r.versiones.map((x) => x.n)) + 1;
    const v = await this.prepararVersion(r.corredoraId, r.id, n, leerArchivo(o.archivo), o.nombre);
    const autor = o.autor?.trim() || r.notariaNombre;
    await this.db.revisionVersion.create({
      data: { revisionId: r.id, n, autor: 'notaria', autorNombre: autor, comentario: o.comentario || null, ...v },
    });
    await this.db.revisionNotarial.update({ where: { id: r.id }, data: { aprobadaNotaria: null } });
    await this.anotar({ corredoraId: r.corredoraId }, r, `${r.notariaNombre} subió la versión ${n} de «${r.titulo}»`);
    await this.avisar(
      r,
      `📄 ${r.notariaNombre} subió la versión ${n} de «${r.titulo}».${o.comentario ? `\nComentario: ${o.comentario.slice(0, 500)}` : ''}\nRevísala en Asset y márcala como final si está lista.`,
    );
    return this.verNotaria(token);
  }

  async aprobarNotaria(token: string, o: z.infer<typeof aprobarEsquema>) {
    const r = await this.delToken(token);
    if (r.estado !== 'abierta') throw new ConflictException('El corredor ya cerró esta revisión.');
    const n = Math.max(0, ...r.versiones.map((x) => x.n));
    await this.db.revisionNotarial.update({ where: { id: r.id }, data: { aprobadaNotaria: n } });
    const quien = o.autor?.trim() || r.notariaNombre;
    await this.anotar(
      { corredoraId: r.corredoraId },
      r,
      `${quien} aprobó sin cambios la versión ${n} de «${r.titulo}»`,
    );
    await this.avisar(
      r,
      `✅ ${quien} aprobó sin cambios la versión ${n} de «${r.titulo}».${o.comentario ? `\nComentario: ${o.comentario.slice(0, 500)}` : ''}\nYa puedes marcarla como final y enviarla a firmar.`,
    );
    return this.verNotaria(token);
  }
}

// ---------------------------------------------------------------- rutas

@Controller('revisiones-notariales')
export class RevisionNotarialController {
  constructor(private readonly s: RevisionNotarialService) {}

  @Post()
  @HttpCode(200)
  crear(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(crearEsquema)) b: z.infer<typeof crearEsquema>) {
    return this.s.crear(u, b);
  }

  @Get()
  listar(@UsuarioActual() u: UsuarioToken, @Query(new ZodPipe(listarEsquema)) f: z.infer<typeof listarEsquema>) {
    return this.s.listar(u, f);
  }

  @Get(':id')
  ver(@UsuarioActual() u: UsuarioToken, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.ver(u, id);
  }

  @Post(':id/version')
  @HttpCode(200)
  version(
    @UsuarioActual() u: UsuarioToken,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(versionEsquema)) b: z.infer<typeof versionEsquema>,
  ) {
    return this.s.versionCorredor(u, id, b);
  }

  @Post(':id/final')
  @HttpCode(200)
  final(
    @UsuarioActual() u: UsuarioToken,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(finalEsquema)) b: z.infer<typeof finalEsquema>,
  ) {
    return this.s.final(u, id, b);
  }

  @Post(':id/reabrir')
  @HttpCode(200)
  reabrir(@UsuarioActual() u: UsuarioToken, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.reabrir(u, id);
  }

  @Post(':id/anular')
  @HttpCode(200)
  anular(@UsuarioActual() u: UsuarioToken, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.anular(u, id);
  }

  @Post(':id/nuevo-link')
  @HttpCode(200)
  nuevoLink(@UsuarioActual() u: UsuarioToken, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.nuevoLink(u, id);
  }

  @Get(':id/final/pdf')
  pdfFinal(@UsuarioActual() u: UsuarioToken, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.pdfFinal(u, id);
  }

  @Get(':id/versiones/:n/:tipo')
  descarga(
    @UsuarioActual() u: UsuarioToken,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('n', ParseIntPipe) n: number,
    @Param('tipo', new ZodPipe(tipoP)) tipo: 'pdf' | 'docx',
  ) {
    return this.s.descargaCorredor(u, id, n, tipo);
  }
}

/** lo que usa asset-notary: sin sesión, el token es la llave. Límite por IP para que no se pueda probar tokens al azar */
@Publico()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('notary/:token')
export class NotaryController {
  constructor(private readonly s: RevisionNotarialService) {}

  @Get()
  ver(@Param('token') token: string) {
    return this.s.verNotaria(token);
  }

  @Get('versiones/:n/ver')
  async verPdf(
    @Param('token') token: string,
    @Param('n', ParseIntPipe) n: number,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { pdf, nombre } = await this.s.pdfNotaria(token, n);
    // el visor de PDF del navegador no abre con la CSP de helmet; el documento lo muestra la misma página (mismo origen)
    res.removeHeader('Content-Security-Policy');
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="${nombre.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '')}"`,
    });
  }

  @Get('versiones/:n/:tipo')
  descarga(
    @Param('token') token: string,
    @Param('n', ParseIntPipe) n: number,
    @Param('tipo', new ZodPipe(tipoP)) tipo: 'pdf' | 'docx',
  ) {
    return this.s.descargaNotaria(token, n, tipo);
  }

  @Post('version')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  version(
    @Param('token') token: string,
    @Body(new ZodPipe(notariaVersionEsquema)) b: z.infer<typeof notariaVersionEsquema>,
  ) {
    return this.s.versionNotaria(token, b);
  }

  @Post('aprobar')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  aprobar(@Param('token') token: string, @Body(new ZodPipe(aprobarEsquema)) b: z.infer<typeof aprobarEsquema>) {
    return this.s.aprobarNotaria(token, b);
  }
}
