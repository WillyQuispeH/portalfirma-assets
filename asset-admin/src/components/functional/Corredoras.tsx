"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSoporte } from "@/store/hooks/useSoporte.hook";
import { fechaHora, hace } from "@/utils/formato";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import NuevaCorredora from "@/components/functional/NuevaCorredora";

export default function Corredoras() {
  const { corredoras, onLoading, error, soporteCorredoras } = useSoporte();
  const [nueva, setNueva] = useState(false);
  useEffect(() => { void soporteCorredoras(); }, [soporteCorredoras]);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Corredoras</h1>
          <p className="text-sm text-gray-500">Abre una corredora para ver todo lo suyo: usuarios, propiedades, personas, negocios, documentos, plantillas, WhatsApp e integraciones.</p>
        </div>
        {!nueva ? <Button label="Nueva corredora" onClick={() => setNueva(true)} /> : null}
      </div>
      {nueva ? <NuevaCorredora alCrear={() => void soporteCorredoras()} alCerrar={() => setNueva(false)} /> : null}
      <ErrorMessage message={error} />
      {onLoading && !corredoras.length ? <Spinner /> : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5">
              <tr><th className="p-3">Corredora</th><th className="p-3">Mensajes</th><th className="p-3">Usuarios</th><th className="p-3">Último ingreso</th><th className="p-3">Conversaciones (7 días)</th></tr>
            </thead>
            <tbody>
              {corredoras.map((c) => (
                <tr key={c.id} className="border-t border-gray-100 hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                  <td className="p-3 font-medium"><Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/usuarios?c=${c.id}&n=${encodeURIComponent(c.nombre)}`}>{c.nombre}</Link>{c.rut ? <div className="text-xs font-normal text-gray-500">{c.rut}</div> : null}</td>
                  <td className="p-3"><Badge tono={c.mensajeria === "CANALES" ? "verde" : "gris"}>{c.mensajeria === "CANALES" ? "Meta propio" : "wechatia"}</Badge></td>
                  <td className="p-3">{c.activos} activos <span className="text-gray-500">de {c.usuarios}</span></td>
                  <td className="p-3" title={fechaHora(c.ultimoIngreso)}>{hace(c.ultimoIngreso)}</td>
                  <td className="p-3">{c.conversaciones7d ? <Badge tono="indigo">{String(c.conversaciones7d)}</Badge> : <span className="text-gray-400">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
