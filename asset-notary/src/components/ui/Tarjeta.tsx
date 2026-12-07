// Tarjeta del kit, igual a la Card del escritorio: blanca con borde y borde inferior marcado; con tono, en color suave.
import type { ReactNode } from "react";
import { cx } from "./cx";

const TONO = {
  lavanda: "bg-lav-soft border-lav-edge/40 border-b-lav-edge text-lav-ink",
} as const;

interface Props {
  titulo?: ReactNode;
  subtitulo?: ReactNode;
  accion?: ReactNode;
  tono?: keyof typeof TONO;
  relleno?: boolean;
  className?: string;
  /** clases del cuerpo (p. ej. para que crezca y llene el alto) */
  cuerpoClassName?: string;
  children: ReactNode;
}

export default function Tarjeta({ titulo, subtitulo, accion, tono, relleno = true, className, cuerpoClassName, children }: Props) {
  return (
    <section className={cx("entra overflow-hidden rounded-card border border-b-[3px] border-solid", tono ? TONO[tono] : "border-edge border-b-edge-b bg-card text-text", className)}>
      {(titulo || accion) && (
        <header className="flex items-start gap-3 px-5 pt-4">
          <div className="min-w-0 flex-1">
            {titulo && <h2 className="m-0 text-[15px] font-semibold">{titulo}</h2>}
            {subtitulo && <p className="m-0 mt-0.5 text-xs text-muted">{subtitulo}</p>}
          </div>
          {accion}
        </header>
      )}
      <div className={cx(relleno ? "px-5 pb-5 pt-4" : "", cuerpoClassName)}>{children}</div>
    </section>
  );
}
