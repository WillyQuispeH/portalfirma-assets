"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSoporte } from "@/store/hooks/useSoporte.hook";
import { fechaHora, hace, telefonoTxt } from "@/utils/formato";
import Spinner from "@/components/ui/Spinner";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import InputText from "@/components/ui/InputText";
import type { IUsuario } from "@/store/interfaces/soporte.interface";

const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); } catch { /* sin portapapeles */ } };

/** le pone una clave temporal a un usuario: la que escribas o una generada; al entrar debe crear una propia (y se cierran sus sesiones) */
function CambiarClave({ usuario, cambiar, alCerrar }: { usuario: IUsuario; cambiar: (usuarioId: string, clave?: string) => Promise<string | null>; alCerrar: () => void }) {
  const [clave, setClave] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [lista, setLista] = useState<string | null>(null);
  const enviar = async () => {
    if (!confirm(`¿Cambiar la clave de ${usuario.nombre}?\n\nSe cierran sus sesiones abiertas y al entrar tendrá que crear una clave propia.`)) return;
    setGuardando(true);
    setLista(await cambiar(usuario.id, clave || undefined));
    setGuardando(false);
  };
  if (lista) {
    const datos = `Correo: ${usuario.email}\nClave temporal: ${lista}`;
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm dark:border-emerald-800 dark:bg-emerald-900/20">
        <h2 className="text-base font-semibold">Clave de {usuario.nombre} cambiada</h2>
        <p>Entrégasela a la persona. <b>No se vuelve a mostrar</b>; al entrar, Asset le pide crear una propia.</p>
        <pre className="whitespace-pre-wrap rounded-md bg-white p-3 font-mono text-xs dark:bg-black/30">{datos}</pre>
        <div className="flex justify-end gap-2">
          <Button label="Copiar" variant="secondary" onClick={() => void copiar(datos)} />
          <Button label="Listo" onClick={alCerrar} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <div>
        <h2 className="text-base font-semibold">Cambiar la clave de {usuario.nombre}</h2>
        <p className="text-xs text-gray-500">{usuario.email}. Si no escribes una, se genera una clave temporal.</p>
      </div>
      <InputText id="claveNueva" label="Clave nueva (opcional, mínimo 8 caracteres)" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" />
      <div className="flex justify-end gap-2">
        <Button label="Cancelar" variant="ghost" onClick={alCerrar} />
        <Button label={guardando ? "Cambiando…" : "Cambiar clave"} disabled={guardando || (clave.length > 0 && clave.length < 8)} onClick={() => void enviar()} />
      </div>
    </div>
  );
}

function Lista() {
  const q = useSearchParams();
  const corredoraId = q.get("c") ?? "";
  const nombre = q.get("n") ?? "";
  const { usuarios, onLoading, error, soporteUsuarios, soporteCambiarClave } = useSoporte();
  const [conClave, setConClave] = useState<IUsuario | null>(null);
  useEffect(() => { if (corredoraId) void soporteUsuarios(corredoraId); }, [corredoraId, soporteUsuarios]);

  if (!corredoraId) return <IrACorredoras />;
  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="usuarios" titulo={`Usuarios de ${nombre}`} />
      <ErrorMessage message={error} />
      {conClave ? <CambiarClave usuario={conClave} cambiar={soporteCambiarClave} alCerrar={() => setConClave(null)} /> : null}
      {onLoading && !usuarios.length ? <Spinner /> : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5">
              <tr><th className="p-3">Usuario</th><th className="p-3">WhatsApp</th><th className="p-3">Último ingreso</th><th className="p-3">Conversaciones</th><th className="p-3">Acciones del Agente</th><th className="p-3" /></tr>
            </thead>
            <tbody>
              {usuarios.map((u) => (
                <tr key={u.id} className="border-t border-gray-100 hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                  <td className="p-3">
                    <Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/usuario?u=${u.id}&n=${encodeURIComponent(u.nombre)}&c=${corredoraId}&cn=${encodeURIComponent(nombre)}`}>{u.nombre}</Link>
                    <span className="ml-2 inline-flex gap-1 align-middle">{u.rol === "ADMIN" ? <Badge tono="amarillo">Admin</Badge> : null}{!u.activo ? <Badge tono="rojo">Inactivo</Badge> : null}</span>
                    <div className="text-xs text-gray-500">{u.email}</div>
                  </td>
                  <td className="p-3">{u.whatsapp?.telefono ? <><Badge tono={u.whatsapp.activo ? "verde" : "gris"}>{u.whatsapp.activo ? "Vinculado" : "Sin activar"}</Badge><div className="text-xs text-gray-500">{telefonoTxt(u.whatsapp.telefono)}</div></> : <span className="text-gray-400">Sin vincular</span>}</td>
                  <td className="p-3" title={fechaHora(u.ultimoIngreso)}>{hace(u.ultimoIngreso)}</td>
                  <td className="p-3">{u.conversaciones}<div className="text-xs text-gray-500">{u.conversaciones ? hace(u.ultimaConversacion) : ""}</div></td>
                  <td className="p-3">{u.acciones}<div className="text-xs text-gray-500">{u.acciones ? hace(u.ultimaAccion) : ""}</div></td>
                  <td className="whitespace-nowrap p-3 text-right"><Button label="Cambiar clave" variant="secondary" onClick={() => setConClave(u)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function Usuarios() {
  return <Suspense fallback={<Spinner />}><Lista /></Suspense>;
}
