"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { fechaHora } from "@/utils/formato";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Spinner from "@/components/ui/Spinner";

const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); } catch { /* sin portapapeles */ } };

/** El WhatsApp de Meta propio de una corredora: conectar su número y elegir cuál usa (las plantillas se gestionan en su pestaña) */
export default function WhatsappMeta({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const { whatsappMeta: w, enlaceWa, onLoading, onSaving, adminWhatsappMeta, adminEnlaceWhatsapp, adminElegirNumero } = useAdmin();
  useEffect(() => { void adminWhatsappMeta(corredoraId); }, [corredoraId, adminWhatsappMeta]);

  if (!w) return onLoading ? <Spinner /> : null;
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">WhatsApp de {nombre} <Badge tono={w.conectado ? "verde" : "gris"}>{w.conectado ? "Conectado" : "Sin conectar"}</Badge></h2>
          <p className="text-xs text-gray-500">El número y las plantillas son de la cuenta de WhatsApp Business de la corredora, nunca de la de Portalfirma.</p>
        </div>
        <Button label="Recargar" variant="secondary" disabled={onLoading} onClick={() => void adminWhatsappMeta(corredoraId)} />
      </div>

      {!w.disponible ? <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">Las integraciones con Meta no están activas en este servidor.</p> : null}
      {w.error ? <p className="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{w.error}</p> : null}

      {/* 1. conectar el número */}
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">1. Número de WhatsApp</h3>
        {w.numeros.length ? (
          <div className="overflow-x-auto rounded-md border border-gray-200 dark:border-white/10">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-2">Número</th><th className="p-2">Nombre</th><th className="p-2">Calidad</th><th className="p-2" /></tr></thead>
              <tbody>
                {w.numeros.map((n) => (
                  <tr key={n.id} className="border-t border-gray-100 dark:border-white/5">
                    <td className="p-2 font-medium">{n.numero ?? n.id} {n.principal ? <Badge tono="verde">En uso</Badge> : null}</td>
                    <td className="p-2 text-gray-500">{n.nombre ?? "—"}{n.coexistencia ? " · con la app del celular" : ""}{n.errorRegistro ? <span className="block text-xs text-red-600">{n.errorRegistro}</span> : null}</td>
                    <td className="p-2 text-gray-500">{n.calidad ?? "—"}</td>
                    <td className="p-2 text-right">{n.principal ? null : <Button label="Usar este número" variant="secondary" disabled={onSaving} onClick={() => { if (confirm(`¿Que Asset envíe desde ${n.numero ?? n.id}?`)) void adminElegirNumero(corredoraId, n.id); }} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-gray-500">Todavía no hay un número conectado.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button label={onSaving ? "Generando…" : w.conectado ? "Generar enlace para reconectar o agregar otro número" : "Generar enlace para conectar su número"} variant={w.conectado ? "secondary" : "primary"} disabled={onSaving || !w.disponible} onClick={() => void adminEnlaceWhatsapp(corredoraId)} />
        </div>
        {enlaceWa ? (
          <div className="flex flex-col gap-2 rounded-md bg-gray-50 p-3 text-sm dark:bg-white/5">
            <p>Mándaselo a quien administra el negocio de la corredora en Meta. Al abrirlo inicia sesión con Facebook y elige o registra el número de WhatsApp de la corredora (Meta le manda un código por SMS o llamada). {enlaceWa.expiraEn ? <span className="text-gray-500">Vence {fechaHora(enlaceWa.expiraEn)}.</span> : null}</p>
            <input readOnly value={enlaceWa.url} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-md border border-gray-300 bg-transparent px-2 py-1.5 font-mono text-xs dark:border-white/20" />
            <div className="flex justify-end"><Button label="Copiar enlace" variant="secondary" onClick={() => void copiar(enlaceWa.url)} /></div>
          </div>
        ) : null}
      </div>

      {/* 2. plantillas: se gestionan en su pestaña */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-gray-50 p-3 text-sm dark:bg-white/5">
        <p>
          <b>2. Plantillas de Asset:</b> {w.plantillas.filter((p) => p.estado === "APPROVED").length} de {w.plantillas.length} aprobadas
          {w.plantillas.some((p) => p.estado === "PENDING") ? " · algunas en revisión" : ""}
          {w.plantillas.some((p) => ["REJECTED", "PAUSED", "DISABLED"].includes(p.estado)) ? " · hay rechazadas" : ""}.
        </p>
        <Link className="rounded-md bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-500" href={`/plantillas-whatsapp?c=${corredoraId}&n=${encodeURIComponent(nombre)}`}>Gestionar plantillas →</Link>
      </div>
    </div>
  );
}
