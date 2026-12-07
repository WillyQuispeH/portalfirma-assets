"use client";
// Zona para elegir o arrastrar un archivo, igual al InputArchivo del escritorio (borde punteado).
import { useRef, useState, type DragEvent } from "react";
import Icono from "./Icono";
import { cx } from "./cx";

interface Props {
  archivo: File | null;
  elegir: (f: File | null) => void;
  accept?: string;
  ayuda?: string;
  disabled?: boolean;
}

const tamano = (b: number) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);

export default function ZonaArchivo({ archivo, elegir, accept, ayuda, disabled }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);
  const soltar = (e: DragEvent) => { e.preventDefault(); setEncima(false); if (!disabled) elegir(e.dataTransfer.files?.[0] ?? null); };
  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      onClick={() => !disabled && ref.current?.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !disabled && ref.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
      onDragLeave={() => setEncima(false)}
      onDrop={soltar}
      className={cx(
        "flex items-center gap-3 rounded-control border-2 border-dashed px-3 py-2.5 transition-colors duration-100",
        encima ? "border-brand bg-lav-soft" : archivo ? "border-green-edge bg-green-soft" : "border-edge",
        disabled ? "opacity-55" : "cursor-pointer hover:bg-hover",
      )}
    >
      <span className={cx("grid size-9 shrink-0 place-items-center rounded-icono", archivo ? "bg-green-soft text-green-softink" : "bg-lav-soft text-lav-softink")}>
        <Icono nombre={archivo ? "check" : "subir"} tam={16} />
      </span>
      <span className="min-w-0">
        <b className="block truncate text-sm font-semibold">{archivo ? archivo.name : "Elige o arrastra el archivo"}</b>
        <small className="block text-xs text-muted">{archivo ? tamano(archivo.size) : ayuda}</small>
      </span>
      <input ref={ref} type="file" className="sr-only" accept={accept} disabled={disabled} onChange={(e) => { elegir(e.target.files?.[0] ?? null); e.target.value = ""; }} />
    </div>
  );
}
