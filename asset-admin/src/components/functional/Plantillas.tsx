"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { hace, fechaHora } from "@/utils/formato";
import { TIPO_FIRMA, TONO_PLANTILLA, ESTADO_PLANTILLA } from "@/utils/plantillas";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";

function Lista({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const { plantillas, onLoading, error, adminPlantillas } = useAdmin();
  useEffect(() => { void adminPlantillas(corredoraId); }, [corredoraId, adminPlantillas]);
  const base = `c=${corredoraId}&n=${encodeURIComponent(nombre)}`;
  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="plantillas" titulo={`Plantillas de ${nombre}`} />
      <ErrorMessage message={error} />
      {onLoading && !plantillas.length ? <Spinner /> : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Plantilla</th><th className="p-3">Estado</th><th className="p-3">Versión</th><th className="p-3">Cómo se firma</th><th className="p-3">Actualizada</th></tr></thead>
            <tbody>
              {plantillas.map((p) => (
                <tr key={p.nombre} className="border-t border-gray-100 align-top hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                  <td className="p-3"><Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/plantilla?${base}&nombre=${p.nombre}`}>{p.titulo}</Link><div className="text-xs text-gray-500">{p.descripcion}</div></td>
                  <td className="p-3"><Badge tono={TONO_PLANTILLA[p.estado]}>{ESTADO_PLANTILLA[p.estado]}</Badge>{p.aprobacion ? <div className="mt-0.5 text-xs text-gray-500">revisó {p.aprobacion.revisor}</div> : null}</td>
                  <td className="p-3">{p.version ? `v${p.version}` : "Base"}{p.cambiadas ? <div className="text-xs text-gray-500">{p.cambiadas} de {p.editables} cláusulas propias</div> : null}</td>
                  <td className="p-3">{TIPO_FIRMA[p.firma.tipoFirma]}{p.firma.tramite === "legalization" ? <div className="text-xs text-gray-500">con legalización notarial</div> : null}</td>
                  <td className="whitespace-nowrap p-3" title={fechaHora(p.actualizada)}>{p.actualizada ? hace(p.actualizada) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  return c ? <Lista corredoraId={c} nombre={q.get("n") ?? ""} /> : <IrACorredoras />;
}

export default function Plantillas() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
