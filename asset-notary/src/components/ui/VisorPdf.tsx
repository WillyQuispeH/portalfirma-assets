"use client";
// Visor de PDF con pdf.js (sin <iframe>), el mismo del escritorio (desktop/src/ui/components/functional/agenda/VisorPdf.tsx):
// dibuja la página en un canvas y, por defecto, la hoja cabe ENTERA en el espacio que tiene. Abajo al centro flotan las flechas
// de página y el zoom; con zoom mayor a 100 % la hoja se arrastra. Recibe la dirección del PDF (mismo origen) o sus bytes.
import { useEffect, useRef, useState, type PointerEvent as PointerEventR } from "react";
import Boton from "./Boton";
import Spinner from "./Spinner";
import { cx } from "./cx";

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_PASO = 0.25;
const RECURSOS = "/pdfjs/"; // worker, fuentes estándar y cmaps de pdfjs-dist (copiados en public/pdfjs)

type PdfJs = typeof import("pdfjs-dist");
type Documento = Awaited<ReturnType<PdfJs["getDocument"]>["promise"]>;

let cargador: Promise<PdfJs> | null = null;
function pdfjs() {
  cargador ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = `${RECURSOS}pdf.worker.min.js`;
    return m;
  });
  return cargador;
}

interface Props {
  /** dirección del PDF (mismo origen) */
  url?: string;
  bytes?: Uint8Array;
  /** pagina = la hoja cabe entera (por defecto); ancho = llena el ancho */
  ajustar?: "pagina" | "ancho";
  /** botones − / + y arrastrar con zoom */
  zoom?: boolean;
  className?: string;
}

export default function VisorPdf({ url, bytes, ajustar = "pagina", zoom = true, className }: Props) {
  const marco = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const centro = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<Documento | null>(null);
  const [pagina, setPagina] = useState(1);
  const [error, setError] = useState("");
  const [factor, setFactor] = useState(1);
  const [arrastrando, setArrastrando] = useState(false);
  const pan = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const ultimoTam = useRef({ w: 0, h: 0 });
  const centrarScroll = useRef(false);

  // abre el documento
  useEffect(() => {
    let vivo = true;
    let doc: Documento | null = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- otro documento: se vuelve a la página 1 y sin zoom
    setPdf(null);
    setPagina(1);
    setFactor(1);
    setError("");
    (async () => {
      try {
        const lib = await pdfjs();
        let datos = bytes ? new Uint8Array(bytes) : null; // copia: pdf.js se queda con el buffer
        if (!datos) {
          const r = await fetch(url!, { cache: "no-store" });
          if (!r.ok) throw new Error(r.status === 410 ? "Este link ya no sirve." : "No se pudo abrir el documento.");
          datos = new Uint8Array(await r.arrayBuffer());
        }
        doc = await lib.getDocument({ data: datos, isEvalSupported: false, standardFontDataUrl: `${RECURSOS}standard_fonts/`, cMapUrl: `${RECURSOS}cmaps/`, cMapPacked: true }).promise;
        if (vivo) setPdf(doc);
        else void doc.destroy();
      } catch (e) {
        if (vivo) setError((e as Error).message || "No se pudo abrir el documento.");
      }
    })();
    return () => {
      vivo = false;
      void doc?.destroy().catch(() => null);
    };
  }, [url, bytes]);

  // dibuja la página midiendo el marco (estable, sin barra de scroll) y la vuelve a dibujar si cambia el tamaño
  useEffect(() => {
    const outer = marco.current;
    const mid = centro.current;
    const box = caja.current;
    if (!pdf || !outer || !mid || !box) return;
    let vivo = true;
    ultimoTam.current = { w: 0, h: 0 };
    centrarScroll.current = factor > 1;
    const dibujar = async () => {
      const pad = factor > 1 ? 8 : 24;
      const wBox = Math.max(120, outer.clientWidth - pad);
      const hBox = Math.max(120, outer.clientHeight - pad);
      if (Math.abs(wBox - ultimoTam.current.w) < 2 && Math.abs(hBox - ultimoTam.current.h) < 2 && mid.querySelector("canvas")) return;
      ultimoTam.current = { w: wBox, h: hBox };
      const page = await pdf.getPage(pagina);
      const vp0 = page.getViewport({ scale: 1 });
      const dpr = window.devicePixelRatio || 1;
      const base = (ajustar === "pagina" ? Math.min(wBox / vp0.width, hBox / vp0.height) : wBox / vp0.width) * 0.995;
      const escala = base * factor;
      const vp = page.getViewport({ scale: escala * dpr });
      const c = document.createElement("canvas");
      c.width = vp.width;
      c.height = vp.height;
      c.style.width = `${Math.floor(vp0.width * escala)}px`;
      c.style.height = `${Math.floor(vp0.height * escala)}px`;
      c.style.display = "block";
      c.draggable = false;
      await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
      if (!vivo) return;
      mid.replaceChildren(c);
      if (centrarScroll.current) {
        centrarScroll.current = false;
        requestAnimationFrame(() => {
          box.scrollLeft = Math.max(0, (box.scrollWidth - box.clientWidth) / 2);
          box.scrollTop = Math.max(0, (box.scrollHeight - box.clientHeight) / 2);
        });
      }
    };
    const intentar = () => void dibujar().catch(() => null); // un dibujo viejo cancelado por pdf.js se ignora
    intentar();
    const obs = new ResizeObserver(intentar);
    obs.observe(outer);
    return () => {
      vivo = false;
      obs.disconnect();
    };
  }, [pdf, pagina, ajustar, factor]);

  const puedePan = zoom && factor > 1;
  const alBajar = (e: PointerEventR<HTMLDivElement>) => {
    const el = caja.current;
    if (!puedePan || e.button !== 0 || !el) return;
    if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    pan.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop };
    setArrastrando(true);
  };
  const alMover = (e: PointerEventR<HTMLDivElement>) => {
    const p = pan.current;
    const el = caja.current;
    if (!p || !el) return;
    el.scrollLeft = p.sl - (e.clientX - p.x);
    el.scrollTop = p.st - (e.clientY - p.y);
  };
  const alSoltar = (e: PointerEventR<HTMLDivElement>) => {
    if (!pan.current) return;
    pan.current = null;
    setArrastrando(false);
    try {
      caja.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* ya soltado */
    }
  };
  const cambiarZoom = (dir: 1 | -1) => setFactor((f) => Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, f + dir * ZOOM_PASO)) * 100) / 100);

  const paginas = pdf?.numPages ?? 0;
  return (
    <div ref={marco} className={cx("relative h-full min-h-0 w-full overflow-hidden rounded-icono bg-sunken", className)} data-visor-pdf>
      <div
        ref={caja}
        className={cx(
          "h-full w-full [&_canvas]:select-none [&_canvas]:rounded [&_canvas]:bg-white [&_canvas]:shadow-md",
          puedePan ? cx("overflow-auto overscroll-contain", arrastrando ? "cursor-grabbing" : "cursor-grab") : ajustar === "ancho" ? "overflow-auto" : "overflow-hidden",
        )}
        onPointerDown={alBajar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
      >
        <div ref={centro} className="grid h-max min-h-full w-max min-w-full place-items-center p-3">
          {error ? <p className="m-0 text-sm text-muted">{error}</p> : !pdf && <Spinner className="size-6 text-muted" />}
        </div>
      </div>
      {pdf && (paginas > 1 || zoom) && (
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-control border border-solid border-edge bg-card/95 px-2 py-1 text-xs text-muted shadow-md" data-paginador>
          {paginas > 1 && (
            <>
              <Boton variante="secundario" tamano="sm" icono="chevL" aria-label="Página anterior" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} />
              <span className="whitespace-nowrap">Página {pagina} de {paginas}</span>
              <Boton variante="secundario" tamano="sm" icono="chevR" aria-label="Página siguiente" disabled={pagina >= paginas} onClick={() => setPagina((p) => p + 1)} />
            </>
          )}
          {zoom && (
            <>
              {paginas > 1 && <span className="mx-0.5 h-4 w-px bg-edge" aria-hidden="true" />}
              <Boton variante="secundario" tamano="sm" icono="zoomOut" aria-label="Alejar" disabled={factor <= ZOOM_MIN} onClick={() => cambiarZoom(-1)} />
              <button type="button" className="min-w-12 cursor-pointer border-0 bg-transparent p-0 text-xs font-semibold text-muted hover:text-text" title="Ver la hoja entera" onClick={() => setFactor(1)}>
                {Math.round(factor * 100)}%
              </button>
              <Boton variante="secundario" tamano="sm" icono="zoomIn" aria-label="Acercar" disabled={factor >= ZOOM_MAX} onClick={() => cambiarZoom(1)} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
