// Barra superior de la notaría: la misma del escritorio, con la pestaña «Revisión notarial» y quién envía el documento.
import { Avatar, BarraSuperior } from "@/components/ui";
import type { Revision } from "@/lib/api";

export default function Cabecera({ rev }: { rev: Revision }) {
  return (
    <BarraSuperior
      pestanas={[{ texto: "Revisión notarial", activa: true }]}
      derecha={
        <>
          <span className="hidden min-w-0 text-right leading-tight sm:block">
            <b className="block truncate text-[13px] font-semibold">{rev.corredor.nombre || "Corredor"}</b>
            <small className="block truncate text-[11.5px] text-muted">{rev.corredora}</small>
          </span>
          <Avatar nombre={rev.corredor.nombre || rev.corredora} className="size-8 rounded-full" />
        </>
      }
    />
  );
}
