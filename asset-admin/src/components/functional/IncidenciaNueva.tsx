"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useIncidencias } from "@/store/hooks/useIncidencias.hook";
import { MODULOS, PRIORIDADES } from "@/utils/incidencias";
import type { TModuloInc, TPrioridadInc } from "@/store/interfaces/soporte.interface";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import InputText from "@/components/ui/InputText";
import Textarea from "@/components/ui/Textarea";
import Select from "@/components/ui/Select";
import Button from "@/components/ui/Button";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Formulario() {
  const q = useSearchParams();
  const router = useRouter();
  const { onSaving, error, incidenciasCrear } = useIncidencias();
  // lo que viene en la dirección (desde «Reportar» en una conversación o acción) llena el formulario
  const corredoraId = UUID.test(q.get("c") ?? "") ? (q.get("c") as string) : undefined;
  const usuarioId = UUID.test(q.get("u") ?? "") ? (q.get("u") as string) : undefined;
  const enlace = q.get("enlace") ?? "";
  const [titulo, setTitulo] = useState(q.get("titulo") ?? "");
  const [descripcion, setDescripcion] = useState("");
  const [modulo, setModulo] = useState<TModuloInc>(MODULOS.some(([m]) => m === q.get("modulo")) ? (q.get("modulo") as TModuloInc) : "otro");
  const [prioridad, setPrioridad] = useState<TPrioridadInc>("media");
  const [aviso, setAviso] = useState("");

  const guardar = async () => {
    if (titulo.trim().length < 3) return setAviso("Escribe un título de al menos 3 letras.");
    setAviso("");
    const i = await incidenciasCrear({ titulo: titulo.trim(), descripcion: descripcion.trim(), modulo, prioridad, corredoraId, usuarioId, enlace: enlace.startsWith("/") ? enlace : undefined });
    if (i) router.replace(`/incidencia?id=${i.id}`);
  };

  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <div>
        <p className="text-sm"><Link href="/incidencias" className="text-indigo-600 hover:underline dark:text-indigo-400">Incidencias</Link> / Nueva</p>
        <h1 className="text-2xl font-bold">Nueva incidencia</h1>
      </div>
      {q.get("cn") || q.get("un") ? (
        <p className="rounded-md bg-gray-50 px-3 py-2 text-sm dark:bg-white/5">
          <b>{q.get("un") || "—"}</b>{q.get("cn") ? <span className="text-gray-500"> · {q.get("cn")}</span> : null}
          {enlace.startsWith("/") ? <> · <Link href={enlace} className="text-indigo-600 hover:underline dark:text-indigo-400">ver lo que falló</Link></> : null}
        </p>
      ) : null}
      <InputText id="titulo" label="Qué pasó" placeholder="Ej.: El Agente no encuentra a la persona por su RUT" maxLength={160} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      <Textarea id="descripcion" label="Detalle (opcional)" placeholder="Qué hizo el usuario, qué esperaba y qué pasó en cambio." maxLength={5000} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Select id="modulo" label="Módulo" value={modulo} onChange={(e) => setModulo(e.target.value as TModuloInc)} opciones={MODULOS} />
        <Select id="prioridad" label="Prioridad" value={prioridad} onChange={(e) => setPrioridad(e.target.value as TPrioridadInc)} opciones={PRIORIDADES} />
      </div>
      <ErrorMessage message={aviso || error} />
      <div className="flex justify-end gap-2">
        <Button label="Cancelar" variant="secondary" onClick={() => router.back()} />
        <Button label={onSaving ? "Guardando…" : "Crear incidencia"} disabled={onSaving} onClick={guardar} />
      </div>
    </section>
  );
}

export default function IncidenciaNueva() {
  return <Suspense fallback={<Spinner />}><Formulario /></Suspense>;
}
