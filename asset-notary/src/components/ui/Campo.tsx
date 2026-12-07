"use client";
// Campo del kit, igual al del escritorio: superficie gris con la etiqueta adentro y borde inferior que se vuelve azul al escribir.
import { useId } from "react";
import { cx } from "./cx";

interface Props {
  etiqueta: string;
  valor: string;
  cambiar: (v: string) => void;
  max?: number;
  largo?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

export default function Campo({ etiqueta, valor, cambiar, max, largo, disabled, placeholder }: Props) {
  const id = useId();
  const caja = "block w-full border-0 bg-transparent p-0 text-sm leading-snug text-text outline-none placeholder:text-muted disabled:opacity-60";
  return (
    <div className="flex min-h-14 flex-col justify-center rounded-control border-b-2 border-solid border-b-edge bg-gray-soft px-3 py-2 transition-colors focus-within:border-b-brand focus-within:bg-blue-soft">
      <label htmlFor={id} className="mb-0.5 block text-[11px] font-medium leading-tight text-muted">{etiqueta}</label>
      {largo ? (
        <textarea id={id} className={cx(caja, "resize-none")} rows={3} value={valor} maxLength={max} disabled={disabled} placeholder={placeholder} onChange={(e) => cambiar(e.target.value)} />
      ) : (
        <input id={id} className={caja} value={valor} maxLength={max} disabled={disabled} placeholder={placeholder} onChange={(e) => cambiar(e.target.value)} />
      )}
    </div>
  );
}
