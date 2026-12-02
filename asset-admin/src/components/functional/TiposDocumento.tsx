"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { TIPOS_FIRMA, TRAMITES } from "@/utils/plantillas";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Button from "@/components/ui/Button";
import InputText from "@/components/ui/InputText";
import Select from "@/components/ui/Select";
import type { ITipoDocumento, TTipoFirma } from "@/store/interfaces/admin.interface";

/** un tipo de documento: su nombre, otros nombres, y cómo se firma; se guarda fila por fila */
function Fila({ corredoraId, t }: { corredoraId: string; t: ITipoDocumento }) {
  const { onSaving, adminTipoDocumentoEditar, adminTipoDocumentoBorrar } = useAdmin();
  const [nombre, setNombre] = useState(t.nombre);
  const [tipo, setTipo] = useState<TTipoFirma>(t.tipoFirma);
  const [tramite, setTramite] = useState(t.tramite);
  const [palabras, setPalabras] = useState(t.palabras.join(", "));
  const lista = (s: string) => s.split(",").map((p) => p.trim()).filter((p) => p.length >= 2).slice(0, 12);
  const cambio = nombre.trim() !== t.nombre || tipo !== t.tipoFirma || tramite !== t.tramite || lista(palabras).join(",") !== t.palabras.join(",");
  return (
    <tr className="border-t border-gray-100 align-top dark:border-white/5" data-tipo={t.id}>
      <td className="p-3">
        <InputText label="Nombre" id={`n-${t.id}`} value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} />
        {t.plantilla ? <div className="mt-1 text-xs text-gray-500">También lo arma Asset: la firma es la de su plantilla.</div> : null}
      </td>
      <td className="p-3"><InputText label="Otros nombres" id={`p-${t.id}`} value={palabras} maxLength={400} onChange={(e) => setPalabras(e.target.value)} placeholder="separados por coma" /></td>
      <td className="p-3"><Select label="Tipo de firma" id={`f-${t.id}`} value={tipo} onChange={(e) => setTipo(e.target.value as TTipoFirma)} opciones={TIPOS_FIRMA} /></td>
      <td className="p-3"><Select label="Trámite legal" id={`t-${t.id}`} value={tramite} onChange={(e) => setTramite(e.target.value as ITipoDocumento["tramite"])} opciones={TRAMITES} /></td>
      <td className="p-3">
        <div className="flex justify-end gap-2 pt-6">
          <Button variant="secondary" label="Borrar" disabled={onSaving} onClick={() => { if (confirm(`¿Borrar «${t.nombre}»?`)) void adminTipoDocumentoBorrar(corredoraId, t.id); }} />
          <Button label="Guardar" disabled={onSaving || !cambio || nombre.trim().length < 2} onClick={() => void adminTipoDocumentoEditar(corredoraId, t.id, { nombre: nombre.trim(), tipoFirma: tipo, tramite, palabras: lista(palabras) })} />
        </div>
      </td>
    </tr>
  );
}

/** agregar un tipo nuevo */
function Nuevo({ corredoraId }: { corredoraId: string }) {
  const { onSaving, adminTipoDocumentoCrear } = useAdmin();
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<TTipoFirma>("avanzada");
  const [tramite, setTramite] = useState<ITipoDocumento["tramite"]>("none");
  const agregar = async () => {
    if (await adminTipoDocumentoCrear(corredoraId, { nombre: nombre.trim(), tipoFirma: tipo, tramite })) setNombre("");
  };
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 p-3 dark:border-white/10">
      <InputText label="Agregar tipo de documento" id="nuevoTipo" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} placeholder="p. ej. Finiquito de arriendo" />
      <Select label="Tipo de firma" id="nuevoFirma" value={tipo} onChange={(e) => setTipo(e.target.value as TTipoFirma)} opciones={TIPOS_FIRMA} />
      <Select label="Trámite legal" id="nuevoTramite" value={tramite} onChange={(e) => setTramite(e.target.value as ITipoDocumento["tramite"])} opciones={TRAMITES} />
      <Button label={onSaving ? "Guardando…" : "Agregar"} disabled={onSaving || nombre.trim().length < 2} onClick={() => void agregar()} />
    </div>
  );
}

function Lista({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const { tiposDocumento, onLoading, error, aviso, adminTiposDocumento } = useAdmin();
  useEffect(() => { void adminTiposDocumento(corredoraId); }, [corredoraId, adminTiposDocumento]);
  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="tipos-documento" titulo={`Tipos de documento de ${nombre}`} />
      <p className="text-sm text-gray-500">Cómo se firma cada documento de la corredora. Al subir uno a firmar (en la app o por WhatsApp), Asset lo reconoce y llena solo el tipo de firma y el trámite legal.</p>
      <ErrorMessage message={error} />
      {aviso ? <p className="text-sm text-green-700 dark:text-green-400">{aviso}</p> : null}
      <Nuevo corredoraId={corredoraId} />
      {onLoading && !tiposDocumento.length ? <Spinner /> : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <tbody>{tiposDocumento.map((t) => <Fila key={`${t.id}-${t.nombre}-${t.tipoFirma}-${t.tramite}-${t.palabras.join(",")}`} corredoraId={corredoraId} t={t} />)}</tbody>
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

export default function TiposDocumento() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
