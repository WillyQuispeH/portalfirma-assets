// Dato destacado: cuadrito de ícono en tono suave, etiqueta y valor (como la barra de la ficha del negocio en el escritorio).
import type { ReactNode } from "react";
import Icono from "./Icono";
import { cx } from "./cx";
import type { Tono } from "./Etiqueta";

const SUAVE: Record<Tono, string> = {
  gris: "bg-gray-soft text-muted",
  lavanda: "bg-lav-soft text-lav-softink",
  verde: "bg-green-soft text-green-softink",
  amarillo: "bg-yellow-soft text-yellow-softink",
  durazno: "bg-peach-soft text-peach-softink",
  azul: "bg-blue-soft text-blue-softink",
  rojo: "bg-red-soft text-red-softink",
};

export default function Kpi({ icono, etiqueta, valor, tono = "lavanda" }: { icono: string; etiqueta: string; valor: ReactNode; tono?: Tono }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className={cx("grid size-9 shrink-0 place-items-center rounded-icono", SUAVE[tono])}>
        <Icono nombre={icono} tam={16} />
      </span>
      <span className="min-w-0">
        <b className="block truncate text-sm font-semibold">{valor}</b>
        <small className="block truncate text-xs text-muted">{etiqueta}</small>
      </span>
    </div>
  );
}
