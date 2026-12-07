// Barra superior igual a la del escritorio (.topbar): 56 px, blanca con línea inferior, logo, pestañas y la cuenta a la derecha.
import type { ReactNode } from "react";
import Marca from "./Marca";
import { cx } from "./cx";

export interface Pestana {
  texto: string;
  activa?: boolean;
}

export default function BarraSuperior({ pestanas = [], derecha }: { pestanas?: Pestana[]; derecha?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-3.5 border-b border-solid border-[#e5e7ef] bg-card px-4">
      <Marca />
      {pestanas.length > 0 && (
        <nav className="flex min-w-0 items-center gap-px overflow-x-auto">
          {pestanas.map((p) => (
            <span
              key={p.texto}
              aria-current={p.activa ? "page" : undefined}
              className={cx("inline-flex h-8 items-center whitespace-nowrap rounded-control px-2.5 text-[13px]", p.activa ? "bg-[#eceefe] font-semibold text-brand" : "font-medium text-muted")}
            >
              {p.texto}
            </span>
          ))}
        </nav>
      )}
      {derecha && <div className="ml-auto flex flex-none items-center gap-2">{derecha}</div>}
    </header>
  );
}
