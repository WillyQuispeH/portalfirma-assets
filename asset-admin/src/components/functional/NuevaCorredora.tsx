"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import Button from "@/components/ui/Button";
import InputText from "@/components/ui/InputText";
import Select from "@/components/ui/Select";
import ErrorMessage from "@/components/ui/ErrorMessage";

const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); } catch { /* sin portapapeles */ } };

/** Crear una corredora con su primer administrador; la clave temporal se muestra una sola vez */
export default function NuevaCorredora({ alCrear, alCerrar }: { alCrear: () => void; alCerrar: () => void }) {
  const { adminCrearCorredora, corredoraNueva, adminLimpiarCorredoraNueva, onSaving, error } = useAdmin();
  const [d, setD] = useState({ nombre: "", rut: "", adminNombre: "", adminEmail: "", clave: "", mensajeria: "CANALES" as "CANALES" | "WECHATIA" });
  const poner = (k: keyof typeof d) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }));
  const listo = d.nombre.trim().length >= 2 && d.adminNombre.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(d.adminEmail.trim()) && (!d.clave || d.clave.length >= 8);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await adminCrearCorredora({
      nombre: d.nombre.trim(),
      ...(d.rut.trim() ? { rut: d.rut.trim() } : {}),
      mensajeria: d.mensajeria,
      admin: { nombre: d.adminNombre.trim(), email: d.adminEmail.trim(), ...(d.clave ? { clave: d.clave } : {}) },
    });
    if (ok) alCrear();
  };
  const cerrar = () => { adminLimpiarCorredoraNueva(); alCerrar(); };

  if (corredoraNueva) {
    const c = corredoraNueva;
    const credenciales = `Corredora: ${c.nombre}\nCorreo: ${c.admin.email}\nClave temporal: ${c.admin.claveTemporal}`;
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm dark:border-emerald-800 dark:bg-emerald-900/20">
        <h2 className="text-base font-semibold">Corredora «{c.nombre}» creada</h2>
        <p>Entrega estos datos a su administrador. <b>La clave no se vuelve a mostrar</b>; al entrar, Asset le pide crear una propia.</p>
        <pre className="whitespace-pre-wrap rounded-md bg-white p-3 font-mono text-xs dark:bg-black/30">{credenciales}</pre>
        <div className="flex flex-wrap justify-end gap-2">
          <Button label="Copiar datos" variant="secondary" onClick={() => void copiar(credenciales)} />
          <Link className="rounded-md bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-500" href={`/integraciones?c=${c.id}&n=${encodeURIComponent(c.nombre)}`}>
            {c.mensajeria === "CANALES" ? "Conectar su WhatsApp →" : "Ir a sus integraciones →"}
          </Link>
          <Button label="Listo" variant="ghost" onClick={cerrar} />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <div>
        <h2 className="text-base font-semibold">Nueva corredora</h2>
        <p className="text-xs text-gray-500">Se crea con su primer administrador. Después se conecta su WhatsApp y se envían sus plantillas a revisión (en Integraciones).</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <InputText id="ncNombre" label="Nombre de la corredora" value={d.nombre} onChange={poner("nombre")} autoComplete="off" />
        <InputText id="ncRut" label="RUT (opcional)" placeholder="76.123.456-7" value={d.rut} onChange={poner("rut")} autoComplete="off" />
        <InputText id="ncAdmin" label="Administrador: nombre" value={d.adminNombre} onChange={poner("adminNombre")} autoComplete="off" />
        <InputText id="ncCorreo" label="Administrador: correo" type="email" value={d.adminEmail} onChange={poner("adminEmail")} autoComplete="off" />
        <InputText id="ncClave" label="Clave inicial (opcional)" type="text" placeholder="Si la dejas vacía se genera una" value={d.clave} onChange={poner("clave")} autoComplete="off" />
        <Select id="ncMensajeria" label="Mensajes (WhatsApp, Messenger, Instagram)" value={d.mensajeria} onChange={poner("mensajeria")}
          opciones={[["CANALES", "Meta propio (su número y su cuenta de Meta)"], ["WECHATIA", "wechatia"]]} />
      </div>
      <ErrorMessage message={error} />
      <div className="flex justify-end gap-2">
        <Button label="Cancelar" variant="ghost" onClick={cerrar} />
        <Button label={onSaving ? "Creando…" : "Crear corredora"} type="submit" disabled={!listo || onSaving} />
      </div>
    </form>
  );
}
