// Mensaje en línea (éxito, información o error) en tono suave.
import type { ReactNode } from "react";
import Icono from "./Icono";
import { cx } from "./cx";

const TONO = { ok: "bg-green-soft text-green-softink", info: "bg-blue-soft text-blue-softink", error: "bg-red-soft text-red-softink" } as const;
const ICONO = { ok: "check", info: "escudo", error: "alerta" } as const;

export default function Aviso({ tono = "info", children, cerrar }: { tono?: keyof typeof TONO; children: ReactNode; cerrar?: () => void }) {
  return (
    <div role={tono === "error" ? "alert" : "status"} className={cx("entra flex items-start gap-2.5 rounded-control px-3 py-2.5 text-sm font-medium", TONO[tono])}>
      <Icono nombre={ICONO[tono]} tam={16} className="mt-0.5 shrink-0" />
      <span className="flex-1">{children}</span>
      {cerrar && (
        <button onClick={cerrar} aria-label="Cerrar" className="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-current opacity-70 hover:opacity-100">
          <Icono nombre="x" tam={16} />
        </button>
      )}
    </div>
  );
}
