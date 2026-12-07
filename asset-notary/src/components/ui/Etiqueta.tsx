// Píldora de estado, igual al Badge del escritorio.
import type { ReactNode } from "react";
import { cx } from "./cx";

export type Tono = "gris" | "lavanda" | "verde" | "amarillo" | "durazno" | "azul" | "rojo";
const TONO: Record<Tono, string> = {
  gris: "bg-gray-soft text-muted",
  lavanda: "bg-lav-soft text-lav-softink",
  verde: "bg-green-soft text-green-softink",
  amarillo: "bg-yellow-soft text-yellow-softink",
  durazno: "bg-peach-soft text-peach-softink",
  azul: "bg-blue-soft text-blue-softink",
  rojo: "bg-red-soft text-red-softink",
};

export default function Etiqueta({ tono = "gris", punto, children }: { tono?: Tono; punto?: boolean; children: ReactNode }) {
  return (
    <span className={cx("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold", TONO[tono])}>
      {punto && <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}
