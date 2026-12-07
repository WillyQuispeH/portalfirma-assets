// Iniciales en un cuadrito de tono suave (como los avatares del escritorio).
import { cx } from "./cx";

const iniciales = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";

export default function Avatar({ nombre, tono = "lavanda", className }: { nombre: string; tono?: "lavanda" | "durazno"; className?: string }) {
  return (
    <span className={cx("grid size-9 shrink-0 place-items-center rounded-icono text-xs font-bold", tono === "durazno" ? "bg-peach-soft text-peach-softink" : "bg-lav-soft text-lav-softink", className)}>
      {iniciales(nombre)}
    </span>
  );
}
