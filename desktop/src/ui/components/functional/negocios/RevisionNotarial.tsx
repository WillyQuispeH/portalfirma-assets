// «Notaría» del negocio (modal-159, en la barra de la ficha): el corredor manda un documento a una notaría con un link
// (asset-notary, notary-asset.portalfirma.cl). La notaría baja el Word, sube su versión o aprueba sin cambios; aquí se ven las
// versiones, se marca la final y esa es la que se envía a firmar (pantalla «Enviar a firmar», ligada al negocio).
// El servidor guarda todo (api/src/documentos/revision-notarial.ts); la app sube, muestra y abre.
import { useCallback, useEffect, useState } from 'react';
import Boton from '../../ui/Boton';
import Badge from '../../ui/Badge';
import Input from '../../ui/Input';
import Select from '../../ui/Select';
import Textarea from '../../ui/Textarea';
import InputArchivo from '../../ui/InputArchivo';
import EstadoVacio from '../../ui/EstadoVacio';
import MenuMas from '../../ui/MenuMas';
import { confirmar, enviarArchivoAFirmar, toast } from '../../../utils/app';
import { whatsapp } from '../ficha/comun';
import { fecha } from '../../../utils/formato';
import { revisionNotarialService as rn } from '../../../store/services/revision-notarial.service';
import type { IRevisionNotarial, TDocumentoNotarial } from '../../../store/interfaces/revision-notarial.interface';
import type { INegocioDetalle } from '../../../store/interfaces/negocio.interface';

export const DOCUMENTOS_NOTARIALES: { value: TDocumentoNotarial; label: string }[] = [
  { value: 'promesa', label: 'Promesa de compraventa' },
  { value: 'escritura', label: 'Escritura de compraventa' },
  { value: 'mandato_venta', label: 'Mandato de venta' },
  { value: 'mandato_arriendo', label: 'Mandato de arriendo' },
  { value: 'contrato_arriendo', label: 'Contrato de arriendo' },
  { value: 'carta_oferta', label: 'Carta oferta' },
  { value: 'acta_entrega', label: 'Acta de entrega' },
  { value: 'otro', label: 'Otro documento' },
];
const nombreDoc = (d: string) => DOCUMENTOS_NOTARIALES.find((x) => x.value === d)?.label || 'Documento';

/** resumen de una línea para la barra de la ficha */
export function resumenNotaria(l: IRevisionNotarial[] | null) {
  if (!l) return 'Revisión con la notaría';
  const vivas = l.filter((r) => r.estado !== 'anulada');
  if (!vivas.length) return 'Sin revisiones';
  const r = vivas[0]; const ult = r.versiones.at(-1);
  if (r.estado === 'final') return `${nombreDoc(r.documento)}: versión ${r.versionFinal} final`;
  if (r.aprobadaNotaria) return `${nombreDoc(r.documento)}: aprobada por la notaría`;
  if (ult?.autor === 'notaria') return `${nombreDoc(r.documento)}: la notaría subió la v${ult.n}`;
  return `${nombreDoc(r.documento)}: esperando a la notaría`;
}


async function leer(f: File) { return new Uint8Array(await f.arrayBuffer()); }
const valido = (f: File) => /\.(docx|pdf)$/i.test(f.name) && f.size <= 20 * 1024 * 1024;
const avisoArchivo = (f: File) => (/\.doc$/i.test(f.name) ? 'Es un Word antiguo (.doc): guárdalo como .docx y vuelve a elegirlo.' : f.size > 20 * 1024 * 1024 ? 'El archivo supera los 20 MB.' : 'Elige un Word (.docx) o un PDF.');

export default function RevisionNotarial({ n, cambio, cerrar }: { n: INegocioDetalle; cambio?: (l: IRevisionNotarial[]) => void; cerrar?: () => void }) {
  const [lista, setLista] = useState<IRevisionNotarial[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);

  const poner = useCallback((l: IRevisionNotarial[]) => { setLista(l); cambio?.(l); }, [cambio]);
  const cargar = useCallback(async () => {
    try { const r = await rn.listar(n.id); poner(r.revisiones); setError(null); return r.revisiones; }
    catch (e) { setError((e as Error).message); return null; }
  }, [n.id, poner]);
  useEffect(() => { void cargar().then((l) => { if (l && !l.some((r) => r.estado !== 'anulada')) setNueva(true); }); }, [cargar]);

  const actualizar = (r: IRevisionNotarial) => poner((lista || []).map((x) => (x.id === r.id ? r : x)));

  if (error && !lista) return <EstadoVacio compacto icono="alert" texto={error} accion={<Boton variante="secundario" onClick={() => void cargar()}>Reintentar</Boton>} />;
  if (!lista) return <div className="ga-load"><span className="spinner sm" />Cargando…</div>;

  if (nueva) return <Nueva n={n} cancelar={lista.length ? () => setNueva(false) : undefined} creada={(r) => { poner([r, ...lista]); setSel(r.id); setNueva(false); }} />;

  const actual = lista.find((r) => r.id === sel);
  if (actual) return <Detalle r={actual} n={n} volver={lista.length > 1 ? () => setSel(null) : undefined} actualizar={actualizar} recargar={() => void cargar()} cerrar={cerrar} />;
  if (lista.length === 1) return <Detalle r={lista[0]} n={n} actualizar={actualizar} recargar={() => void cargar()} cerrar={cerrar} nueva={() => setNueva(true)} />;

  return (
    <div className="tw:flex tw:flex-col tw:gap-3">
      <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:p-0">
        {lista.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => setSel(r.id)}
              className="tw:flex tw:w-full tw:items-center tw:gap-3 tw:rounded-control tw:border-0 tw:bg-transparent tw:px-2 tw:py-2.5 tw:text-left tw:font-[inherit] tw:text-text tw:cursor-pointer tw:hover:bg-hover">
              <span className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col">
                <b className="tw:truncate tw:text-sm tw:font-semibold">{r.titulo}</b>
                <small className="tw:truncate tw:text-xs tw:text-muted">{r.notaria.nombre} · {r.versiones.length} {r.versiones.length === 1 ? 'versión' : 'versiones'} · {fecha(r.actualizadoEn)}</small>
              </span>
              <EstadoRevision r={r} />
            </button>
          </li>
        ))}
      </ul>
      <div className="tw:flex tw:justify-end">
        <Boton icono="plus" onClick={() => setNueva(true)}>Nueva revisión</Boton>
      </div>
    </div>
  );
}

function EstadoRevision({ r }: { r: IRevisionNotarial }) {
  const ult = r.versiones.at(-1);
  if (r.estado === 'anulada') return <Badge tono="gris">Anulada</Badge>;
  if (r.estado === 'final') return <Badge tono="verde" punto>Versión {r.versionFinal} final</Badge>;
  if (r.vencido) return <Badge tono="rojo">Link vencido</Badge>;
  if (r.aprobadaNotaria) return <Badge tono="verde">Aprobada v{r.aprobadaNotaria}</Badge>;
  if (ult?.autor === 'notaria') return <Badge tono="azul" punto>Nueva versión de la notaría</Badge>;
  return <Badge tono="amarillo">{r.vistoNotariaEn ? 'La notaría la abrió' : 'Esperando a la notaría'}</Badge>;
}

function Nueva({ n, cancelar, creada }: { n: INegocioDetalle; cancelar?: () => void; creada: (r: IRevisionNotarial) => void }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [documento, setDocumento] = useState<TDocumentoNotarial>(n.tipo === 'arriendo' ? 'contrato_arriendo' : 'promesa');
  const [titulo, setTitulo] = useState('');
  const [notaria, setNotaria] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [comentario, setComentario] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [mal, setMal] = useState<string | null>(null);
  const tituloAuto = [nombreDoc(documento), n.prop?.codigo].filter(Boolean).join(' ');

  const enviar = async () => {
    if (!archivo) return setMal('Elige el documento (Word o PDF).');
    if (!notaria.trim()) return setMal('Escribe el nombre de la notaría.');
    setOcupado(true); setMal(null);
    try {
      const r = await rn.crear({
        negocioId: n.id, documento, titulo: titulo.trim() || tituloAuto,
        notaria: { nombre: notaria.trim(), ...(telefono.trim() ? { telefono: telefono.trim() } : {}), ...(correo.trim() ? { correo: correo.trim() } : {}) },
        bytes: await leer(archivo), nombre: archivo.name, ...(comentario.trim() ? { comentario: comentario.trim() } : {}),
      });
      toast('Listo. Copia el link y envíaselo a la notaría.', 5000);
      creada(r.revision);
    } catch (e) { setMal((e as Error).message); setOcupado(false); }
  };

  return (
    <div id="rnNueva" className="tw:flex tw:flex-col tw:gap-3">
      <p className="tw:m-0 tw:text-sm tw:text-muted">Sube el documento y Asset te da un link para la notaría: ahí lo ve, descarga el Word, sube su versión o lo aprueba.</p>
      <InputArchivo id="rnArchivo" etiqueta={archivo ? archivo.name : 'Elegir el documento'} ayuda="Word (.docx) o PDF, hasta 20 MB" icono="file"
        accept=".docx,.pdf" cargando={ocupado}
        onArchivos={([f]) => { if (!valido(f)) { setMal(avisoArchivo(f)); setArchivo(null); } else { setMal(null); setArchivo(f); } }} />
      <div className="tw:grid tw:grid-cols-2 tw:gap-3">
        <Select id="rnDoc" etiqueta="Documento" value={documento} onChange={(e) => setDocumento(e.target.value as TDocumentoNotarial)} opciones={DOCUMENTOS_NOTARIALES.map((d): [string, string] => [d.value, d.label])} disabled={ocupado} />
        <Input id="rnTitulo" etiqueta="Título" placeholder={tituloAuto} value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} disabled={ocupado} />
        <Input id="rnNotaria" etiqueta="Notaría" placeholder="Ej.: Notaría Pérez" value={notaria} onChange={(e) => setNotaria(e.target.value)} maxLength={160} disabled={ocupado} />
        <Input id="rnTel" etiqueta="WhatsApp de la notaría (opcional)" placeholder="+56 9 …" value={telefono} onChange={(e) => setTelefono(e.target.value)} maxLength={40} disabled={ocupado} />
      </div>
      <Input id="rnCorreo" etiqueta="Correo de la notaría (opcional)" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} maxLength={160} disabled={ocupado} />
      <Textarea id="rnComentario" etiqueta="Comentario para la notaría (opcional)" rows={2} value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={2000} disabled={ocupado} />
      {ocupado && <p className="tw:m-0 tw:text-xs tw:text-muted">Preparando el Word y el PDF… puede tardar unos segundos.</p>}
      {mal && <p className="error tw:m-0">{mal}</p>}
      <div className="tw:flex tw:justify-end tw:gap-2">
        {cancelar && <Boton variante="secundario" onClick={cancelar} disabled={ocupado}>Cancelar</Boton>}
        <Boton id="rnCrear" icono="notary" onClick={() => void enviar()} cargando={ocupado} disabled={!archivo}>Crear link para la notaría</Boton>
      </div>
    </div>
  );
}

function Detalle({ r, n, volver, actualizar, recargar, cerrar, nueva }: {
  r: IRevisionNotarial; n: INegocioDetalle; volver?: () => void; actualizar: (r: IRevisionNotarial) => void; recargar: () => void; cerrar?: () => void; nueva?: () => void;
}) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mal, setMal] = useState<string | null>(null);
  const ult = r.versiones.at(-1);
  const abierta = r.estado === 'abierta';

  const hacer = async (que: string, fn: () => Promise<void>) => {
    setOcupado(que); setMal(null);
    try { await fn(); } catch (e) { setMal((e as Error).message); } finally { setOcupado(null); }
  };
  const copiar = (link: string) => hacer('copiar', async () => { await navigator.clipboard.writeText(link); toast('Link copiado.'); });
  const porWsp = (link: string) => {
    void navigator.clipboard.writeText(link).catch(() => null);
    whatsapp(r.notaria.telefono || ''); toast('Abrimos WhatsApp: pega el link (ya está copiado).', 5000);
  };
  const nuevoLink = () => hacer('link', async () => {
    if (!(await confirmar({ titulo: 'Cambiar el link', texto: 'El link anterior deja de servir. Tendrás que enviarle el nuevo a la notaría.', boton: 'Cambiar link', clave: 'modal-160' }))) return;
    const x = await rn.nuevoLink(r.id); actualizar(x.revision); await navigator.clipboard.writeText(x.link).catch(() => null);
    toast('Link nuevo copiado. Envíaselo a la notaría.', 5000);
  });
  const anular = () => hacer('anular', async () => {
    if (!(await confirmar({ titulo: 'Anular la revisión', texto: `La notaría ya no podrá abrir «${r.titulo}».`, boton: 'Anular', clave: 'modal-160', peligro: true }))) return;
    actualizar(await rn.anular(r.id));
  });
  const subir = (f: File) => {
    if (!valido(f)) return setMal(avisoArchivo(f));
    void hacer('subir', async () => { actualizar(await rn.version(r.id, await leer(f), f.name)); toast('Versión subida. La notaría la verá en el mismo link.'); });
  };
  const marcarFinal = (v: number) => hacer('final', async () => { actualizar(await rn.final(r.id, v)); toast(`La versión ${v} quedó como final.`); });
  const firmar = () => hacer('firmar', async () => {
    const archivo = await rn.pdfFinal(r.id);
    window.__negCtx = { id: n.id, etapa: n.etapa }; // la operación queda ligada al negocio (negocios.js, evento pf-operacion)
    cerrar?.();
    await enviarArchivoAFirmar(archivo, null);
  });

  const opciones = [
    ...(nueva ? [{ id: 'rnOtra', texto: 'Nueva revisión', icono: 'plus', alTocar: nueva }] : []),
    ...(abierta ? [{ id: 'rnLinkNuevo', texto: 'Cambiar el link', icono: 'link', alTocar: () => void nuevoLink() }] : []),
    ...(r.estado === 'final' ? [{ id: 'rnReabrir', texto: 'Reabrir la revisión', icono: 'edit', alTocar: () => void hacer('reabrir', async () => actualizar(await rn.reabrir(r.id))) }] : []),
    ...(r.estado !== 'anulada' ? [{ id: 'rnAnular', texto: 'Anular', icono: 'x', alTocar: () => void anular() }] : []),
    { id: 'rnRecargar', texto: 'Actualizar', icono: 'rotateR', alTocar: recargar },
  ];

  return (
    <div id="rnDetalle" className="tw:flex tw:flex-col tw:gap-4">
      <div className="tw:flex tw:items-start tw:justify-between tw:gap-3">
        <div className="tw:min-w-0">
          {volver && <button type="button" onClick={volver} className="tw:mb-1 tw:border-0 tw:bg-transparent tw:p-0 tw:text-xs tw:text-muted tw:cursor-pointer tw:hover:text-text">‹ Todas las revisiones</button>}
          <b className="tw:block tw:truncate tw:text-sm tw:font-semibold">{r.titulo}</b>
          <small className="tw:text-xs tw:text-muted">{nombreDoc(r.documento)} · {r.notaria.nombre}{r.vistoNotariaEn ? ` · la abrió el ${fecha(r.vistoNotariaEn)}` : ''}</small>
        </div>
        <EstadoRevision r={r} />
      </div>

      {abierta && r.link && !r.vencido && (
        <div className="tw:flex tw:items-center tw:gap-2">
          <Input id="rnLink" aria-label="Link para la notaría" readOnly value={r.link} clasesCampo="tw:flex-1" onFocus={(e) => e.currentTarget.select()} />
          {r.notaria.telefono && <Boton variante="secundario" icono="whatsapp" onClick={() => porWsp(r.link!)}>WhatsApp</Boton>}
          <Boton id="rnCopiar" variante={r.notaria.telefono ? 'secundario' : 'principal'} icono="link" onClick={() => void copiar(r.link!)}>Copiar</Boton>
        </div>
      )}
      {abierta && r.vencido && <p className="tw:m-0 tw:text-sm tw:text-muted">El link venció. Usa «Cambiar el link» en «⋯» para mandar uno nuevo.</p>}

      <ol className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:p-0">
        {[...r.versiones].reverse().map((v) => (
          <li key={v.n} className="tw:flex tw:items-center tw:gap-3 tw:border-0 tw:border-t tw:border-solid tw:border-edge tw:py-2.5 tw:first:border-t-0">
            <span className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col">
              <span className="tw:flex tw:items-center tw:gap-2">
                <b className="tw:text-sm tw:font-semibold">Versión {v.n}</b>
                {r.versionFinal === v.n && <Badge tono="verde">Final</Badge>}
                {r.aprobadaNotaria === v.n && <Badge tono="verde">Aprobada por la notaría</Badge>}
              </span>
              <small className="tw:truncate tw:text-xs tw:text-muted">{v.autor === 'notaria' ? 'Notaría' : 'Corredor'}: {v.autorNombre || '—'} · {fecha(v.creadoEn)}</small>
              {v.comentario && <small className="tw:text-xs tw:text-text">«{v.comentario}»</small>}
            </span>
            <MenuMas id={`rnV${v.n}`} opciones={[
              { id: `rnPdf${v.n}`, texto: 'Abrir el PDF', icono: 'file', alTocar: () => void hacer('abrir', () => rn.abrir(r.id, v.n, 'pdf').then(() => undefined)) },
              ...(v.tieneWord ? [{ id: `rnDocx${v.n}`, texto: 'Descargar el Word', icono: 'download', alTocar: () => void hacer('abrir', () => rn.abrir(r.id, v.n, 'docx').then(() => undefined)) }] : []),
              ...(abierta ? [{ id: `rnFinal${v.n}`, texto: 'Marcar como final', icono: 'check', alTocar: () => void marcarFinal(v.n) }] : []),
            ]} />
          </li>
        ))}
      </ol>

      {abierta && (
        <InputArchivo id="rnSubir" etiqueta="Subir otra versión" ayuda="Word (.docx) o PDF: la notaría la verá en el mismo link" icono="upload" accept=".docx,.pdf"
          cargando={ocupado === 'subir'} onArchivos={([f]) => subir(f)} />
      )}
      {ocupado === 'subir' && <p className="tw:m-0 tw:text-xs tw:text-muted">Preparando el Word y el PDF… puede tardar unos segundos.</p>}
      {mal && <p className="error tw:m-0">{mal}</p>}

      <div className="tw:flex tw:justify-end tw:gap-2">
        <MenuMas id="rnMas" opciones={opciones} />
        {abierta && ult && (
          <Boton id="rnMarcarFinal" variante={r.aprobadaNotaria === ult.n ? 'principal' : 'secundario'} icono="check" cargando={ocupado === 'final'} onClick={() => void marcarFinal(ult.n)}>
            Marcar la versión {ult.n} como final
          </Boton>
        )}
        {r.estado === 'final' && (
          <Boton id="rnFirmar" icono="sign" cargando={ocupado === 'firmar'} onClick={() => void firmar()}>Enviar a firmar la versión {r.versionFinal}</Boton>
        )}
      </div>
    </div>
  );
}
