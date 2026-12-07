// Las versiones como línea de tiempo; al tocar una, se muestra en el visor.
import { Avatar, Etiqueta, Tarjeta, cx } from "@/components/ui";
import { fecha, type Revision } from "@/lib/api";

export default function Historial({ rev, sel, elegir }: { rev: Revision; sel: number | undefined; elegir: (n: number) => void }) {
  return (
    <Tarjeta titulo="Versiones" accion={<span className="text-xs font-semibold text-muted">{rev.versiones.length}</span>}>
      <ol className="relative m-0 flex list-none flex-col gap-0.5 p-0">
        {[...rev.versiones].reverse().map((v, i, l) => (
          <li key={v.n} className="relative">
            {i < l.length - 1 && <span className="absolute left-[25px] top-11 h-[calc(100%-32px)] w-px bg-edge" aria-hidden="true" />}
            <button
              onClick={() => elegir(v.n)}
              aria-current={v.n === sel}
              className={cx("flex w-full cursor-pointer items-start gap-3 rounded-control border-0 bg-transparent p-2 text-left font-[inherit] text-text transition-colors", v.n === sel ? "bg-lav-soft" : "hover:bg-hover")}
            >
              <Avatar nombre={v.autorNombre || (v.autor === "notaria" ? "Notaría" : "Corredor")} tono={v.autor === "notaria" ? "durazno" : "lavanda"} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">Versión {v.n}</span>
                  <span className="flex gap-1">
                    {rev.versionFinal === v.n && <Etiqueta tono="verde">Final</Etiqueta>}
                    {rev.aprobadaNotaria === v.n && <Etiqueta tono="verde">Aprobada</Etiqueta>}
                  </span>
                </span>
                <span className="block truncate text-xs text-muted">
                  {v.autor === "notaria" ? "Notaría" : "Corredor"} · {v.autorNombre} · {fecha(v.creadoEn)}
                </span>
                {v.comentario && <span className="mt-1.5 block rounded-control bg-sunken px-2.5 py-1.5 text-xs text-text">{v.comentario}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </Tarjeta>
  );
}
