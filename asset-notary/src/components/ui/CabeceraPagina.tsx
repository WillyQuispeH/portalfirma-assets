// Cabecera de una pantalla, igual a la «pegada» del escritorio (.ui-cabecera-pegada): franja a todo el ancho, pegada a la barra
// superior y a los costados, fondo gris suave y el borde inferior grueso de las tarjetas. Arriba las migas, luego sobretítulo,
// título con el degradado del logo y subtítulo; a la derecha, el estado o las acciones.
import { Fragment, type ReactNode } from "react";
import Icono from "./Icono";

interface Props {
  migas?: string[];
  sobretitulo?: ReactNode;
  titulo: ReactNode;
  subtitulo?: ReactNode;
  derecha?: ReactNode;
}

export default function CabeceraPagina({ migas, sobretitulo, titulo, subtitulo, derecha }: Props) {
  return (
    <header className="shrink-0 border-b-[3px] border-solid border-b-edge-b bg-[color-mix(in_srgb,var(--text)_6%,var(--card))] px-6 pb-[22px] pt-3.5">
      {migas && migas.length > 0 && (
        <nav aria-label="Estás en" className="mb-2.5 min-w-0">
          <ol className="m-0 flex list-none flex-wrap items-center gap-1 p-0 text-[13px]">
            {migas.map((m, i) => (
              <Fragment key={i}>
                {i > 0 && <li aria-hidden className="inline-flex text-muted opacity-60"><Icono nombre="chevR" tam={13} /></li>}
                <li className={i === migas.length - 1 ? "max-w-[320px] truncate font-semibold text-text" : "max-w-[320px] truncate text-muted"}>{m}</li>
              </Fragment>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1">
          {sobretitulo && <div className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-muted">{sobretitulo}</div>}
          <h1 className="texto-logo m-0 text-[20px] font-bold leading-tight">{titulo}</h1>
          {subtitulo && <div className="mt-1 text-sm text-muted">{subtitulo}</div>}
        </div>
        {derecha && <div className="ml-auto flex flex-wrap items-center gap-2">{derecha}</div>}
      </div>
    </header>
  );
}
