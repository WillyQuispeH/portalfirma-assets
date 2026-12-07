// Botón del kit, igual al de la app de escritorio: táctil (borde inferior de 3px que baja al presionar) con degradado.
import type { ButtonHTMLAttributes } from "react";
import Icono from "./Icono";
import Spinner from "./Spinner";
import { cx } from "./cx";

type Variante = "principal" | "secundario" | "exito" | "fantasma";
const TACTIL = "border-b-[3px] enabled:active:border-b enabled:active:translate-y-[2px]";
const VAR: Record<Variante, string> = {
  principal: `${TACTIL} boton-brand text-white enabled:hover:brightness-[1.06]`,
  secundario: `${TACTIL} boton-card text-text enabled:hover:brightness-[0.97]`,
  exito: `${TACTIL} boton-green text-green-ink enabled:hover:brightness-[1.05]`,
  fantasma: "bg-transparent border-transparent text-muted enabled:hover:bg-hover enabled:hover:text-text",
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante;
  icono?: string;
  cargando?: boolean;
  bloque?: boolean;
  tamano?: "sm" | "md" | "lg";
}

const TAM = { sm: "h-8 px-3 text-[12.5px]", md: "h-10 px-4 text-sm", lg: "h-12 px-5 text-[15px]" };

export default function Boton({ variante = "principal", icono, cargando, bloque, tamano = "md", className, children, disabled, type = "button", ...p }: Props) {
  const t = tamano === "sm" ? 14 : tamano === "lg" ? 18 : 16;
  return (
    <button
      {...p}
      type={type}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className={cx(
        "relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control border border-solid font-semibold leading-none",
        "cursor-pointer transition-[transform,filter,border-width] duration-100 disabled:cursor-default disabled:opacity-55",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lav-edge",
        TAM[tamano],
        VAR[variante],
        bloque && "w-full",
        className,
      )}
    >
      {cargando ? <Spinner /> : icono && <Icono nombre={icono} tam={t} />}
      {children}
    </button>
  );
}
