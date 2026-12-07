// Pantalla centrada de un mensaje (cargando, link inválido, sin link).
import type { ReactNode } from "react";
import Marca from "./Marca";
import Tarjeta from "./Tarjeta";

export default function Pantalla({ titulo, children, accion }: { titulo: ReactNode; children?: ReactNode; accion?: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 py-16">
      <Marca />
      <Tarjeta className="w-full max-w-md text-center">
        <h1 className="m-0 text-lg font-bold">{titulo}</h1>
        {children && <div className="mt-2 text-sm text-muted">{children}</div>}
        {accion && <div className="mt-5 flex justify-center">{accion}</div>}
      </Tarjeta>
    </main>
  );
}
