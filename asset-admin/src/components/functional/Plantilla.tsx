"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { fechaHora } from "@/utils/formato";
import { rutaReportar } from "@/utils/incidencias";
import { ESTADO_PLANTILLA, TIPOS_FIRMA, TONO_PLANTILLA, TRAMITES, abrirPdf } from "@/utils/plantillas";
import type { IPlantillaDetalle, TTipoFirma } from "@/store/interfaces/admin.interface";
import CorredoraNav from "@/components/layout/CorredoraNav";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import InputText from "@/components/ui/InputText";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";

/** la firma de la plantilla: tipo de firma y legalización notarial */
function Firma({ corredoraId, nombre, d }: { corredoraId: string; nombre: string; d: IPlantillaDetalle }) {
  const { onSaving, adminPlantillaFirma } = useAdmin();
  const [tipo, setTipo] = useState<TTipoFirma>(d.firma.tipoFirma);
  const [tramite, setTramite] = useState(d.firma.tramite);
  const cambio = tipo !== d.firma.tipoFirma || tramite !== d.firma.tramite;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <h2 className="text-base font-semibold">Cómo se firma</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select id="tipoFirma" label="Tipo de firma" value={tipo} onChange={(e) => setTipo(e.target.value as TTipoFirma)} opciones={TIPOS_FIRMA} />
        <Select id="tramite" label="Legalización notarial" value={tramite} onChange={(e) => setTramite(e.target.value as "none" | "legalization")} opciones={TRAMITES} />
      </div>
      <div className="flex justify-end"><Button label={onSaving ? "Guardando…" : "Guardar firma"} disabled={onSaving || !cambio} onClick={() => void adminPlantillaFirma(corredoraId, nombre, { tipoFirma: tipo, tramite })} /></div>
    </div>
  );
}

/** las cláusulas editables: se guardan juntas como una versión nueva */
function Clausulas({ corredoraId, nombre, d }: { corredoraId: string; nombre: string; d: IPlantillaDetalle }) {
  const { onSaving, adminPlantillaGuardar, adminPlantillaPdf, adminPlantillaRestaurar } = useAdmin();
  const editables = d.bloques.filter((b) => b.editable);
  const inicial = Object.fromEntries(editables.map((b) => [b.clave, b.texto ?? ""]));
  const [textos, setTextos] = useState<Record<string, string>>(inicial);
  const [nota, setNota] = useState("");
  const distintas = editables.filter((b) => (textos[b.clave] ?? "") !== (inicial[b.clave] ?? "")).length;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <h2 className="text-base font-semibold">Cláusulas <span className="text-sm font-normal text-gray-500">({editables.length} editables)</span></h2>
      {editables.map((b) => (
        <div key={b.clave} className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`b-${b.clave}`} className="text-sm font-medium">{b.titulo} {b.cambiado ? <Badge tono="amarillo">Texto propio</Badge> : null}</label>
            {textos[b.clave] !== (b.base ?? "") ? <button type="button" onClick={() => setTextos((t) => ({ ...t, [b.clave]: b.base ?? "" }))} className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">Usar el texto base</button> : null}
          </div>
          <Textarea id={`b-${b.clave}`} label="" className="min-h-28 font-mono text-xs" value={textos[b.clave] ?? ""} onChange={(e) => setTextos((t) => ({ ...t, [b.clave]: e.target.value }))} />
        </div>
      ))}
      {d.variables.length ? (
        <details className="text-xs text-gray-500"><summary className="cursor-pointer">Datos que se pueden usar en los textos</summary><p className="mt-1 break-words font-mono">{d.variables.map((v) => `{{${v}}}`).join("  ")}</p></details>
      ) : null}
      <InputText id="nota" label="Nota de la versión (opcional)" placeholder="Qué se corrigió y por qué" maxLength={400} value={nota} onChange={(e) => setNota(e.target.value)} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button label="Volver a la plantilla base" variant="secondary" disabled={onSaving || !d.version} onClick={() => { if (confirm("Los textos propios se reemplazan por los de la plantilla base (queda como versión nueva y podrás volver a la anterior).\n\n¿Continuar?")) void adminPlantillaRestaurar(corredoraId, nombre, 0); }} />
        <Button label="Ver PDF de muestra" variant="secondary" disabled={onSaving} onClick={async () => { const pdf = await adminPlantillaPdf(corredoraId, nombre, textos); if (pdf) abrirPdf(pdf); }} />
        <Button label={onSaving ? "Guardando…" : distintas ? `Guardar versión (${distintas} cambio${distintas > 1 ? "s" : ""})` : "Guardar versión"} disabled={onSaving || !distintas} onClick={() => void adminPlantillaGuardar(corredoraId, nombre, textos, nota.trim())} />
      </div>
    </div>
  );
}

function Aprobacion({ corredoraId, nombre, d }: { corredoraId: string; nombre: string; d: IPlantillaDetalle }) {
  const { onSaving, adminPlantillaAprobar } = useAdmin();
  const [revisor, setRevisor] = useState("");
  const [nota, setNota] = useState("");
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <h2 className="text-base font-semibold">Aprobación legal</h2>
      {d.aprobacion ? <p className="text-sm">Última: versión {d.aprobacion.n} revisada por <b>{d.aprobacion.revisor}</b>, registrada por {d.aprobacion.porNombre} el {fechaHora(d.aprobacion.en)}{d.aprobacion.nota ? <span className="text-gray-500"> · {d.aprobacion.nota}</span> : null}.</p> : <p className="text-sm text-gray-500">Todavía no tiene aprobación registrada.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <InputText id="revisor" label="Quién la revisó (abogado o notario)" value={revisor} onChange={(e) => setRevisor(e.target.value)} />
        <InputText id="notaAprob" label="Nota (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
      </div>
      <div className="flex justify-end"><Button label={onSaving ? "Guardando…" : `Registrar aprobación de la versión ${d.version}`} disabled={onSaving || revisor.trim().length < 2} onClick={async () => { if (await adminPlantillaAprobar(corredoraId, nombre, revisor.trim(), nota.trim())) { setRevisor(""); setNota(""); } }} /></div>
    </div>
  );
}

function Detalle({ corredoraId, nombre, plantilla }: { corredoraId: string; nombre: string; plantilla: string }) {
  const { plantilla: d, onSaving, error, aviso, adminPlantilla, adminLimpiar, adminPlantillaRestaurar } = useAdmin();
  useEffect(() => { adminLimpiar(); void adminPlantilla(corredoraId, plantilla); }, [corredoraId, plantilla, adminPlantilla, adminLimpiar]);
  if (!d) return <>{error ? <ErrorMessage message={error} /> : <Spinner />}</>;

  const base = `c=${corredoraId}&n=${encodeURIComponent(nombre)}`;
  // los formularios se reinician solos cuando llega una versión nueva
  const clave = `${plantilla}-${d.version}-${d.firma.tipoFirma}-${d.firma.tramite}-${d.aprobacion?.en ?? ""}`;
  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="plantillas" titulo={d.titulo} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/plantillas?${base}`} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">‹ Todas las plantillas</Link>
        <Badge tono={TONO_PLANTILLA[d.estado]}>{ESTADO_PLANTILLA[d.estado]}</Badge>
        <Badge>{d.version ? `Versión ${d.version}` : "Plantilla base"}</Badge>
        <span className="text-xs text-gray-500">{d.descripcion}</span>
        <Link href={rutaReportar({ titulo: `Problema con la plantilla ${d.titulo}`, modulo: "plantilla", corredoraId, corredora: nombre, enlace: `/plantilla?${base}&nombre=${plantilla}` })} className="ml-auto rounded-md bg-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20">Reportar</Link>
      </div>
      <ErrorMessage message={error} />
      {aviso ? <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{aviso}</p> : null}

      <Firma key={`f-${clave}`} corredoraId={corredoraId} nombre={plantilla} d={d} />
      <Clausulas key={`c-${clave}`} corredoraId={corredoraId} nombre={plantilla} d={d} />
      <Aprobacion key={`a-${clave}`} corredoraId={corredoraId} nombre={plantilla} d={d} />

      <div className="flex flex-col gap-1 rounded-lg border border-gray-200 p-4 dark:border-white/10">
        <h2 className="mb-1 text-base font-semibold">Versiones</h2>
        {d.versiones.length ? d.versiones.map((v) => (
          <div key={v.n} className="flex items-center justify-between gap-2 text-sm">
            <span><b>Versión {v.n}</b> · {v.cambiadas} cláusula(s) propias · {v.porNombre} · {fechaHora(v.en)}{v.nota ? <span className="text-gray-500"> · {v.nota}</span> : null}{v.n === d.version ? <> <Badge tono="verde">Vigente</Badge></> : null}</span>
            {v.n !== d.version ? <button type="button" disabled={onSaving} onClick={() => { if (confirm(`Se vuelve al texto de la versión ${v.n} (queda como versión nueva).\n\n¿Continuar?`)) void adminPlantillaRestaurar(corredoraId, plantilla, v.n); }} className="text-xs font-medium text-indigo-600 hover:underline disabled:opacity-40 dark:text-indigo-400">Volver a esta</button> : null}
          </div>
        )) : <p className="text-sm text-gray-500">Esta corredora usa la plantilla base: todavía no hay versiones propias.</p>}
      </div>
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  const p = q.get("nombre") ?? "";
  return c && p ? <Detalle corredoraId={c} nombre={q.get("n") ?? ""} plantilla={p} /> : <p className="text-sm text-gray-500">Falta elegir la plantilla. <Link href="/plantillas" className="text-indigo-600 hover:underline">Ir a Plantillas</Link></p>;
}

export default function Plantilla() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
