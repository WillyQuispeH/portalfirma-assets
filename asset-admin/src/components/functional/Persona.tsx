"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { fechaHora, telefonoTxt } from "@/utils/formato";
import { ROL, ROLES } from "@/utils/personas";
import { rutaReportar } from "@/utils/incidencias";
import type { IPersonaDatos, IPersonaEdicion, TRolPersona } from "@/store/interfaces/admin.interface";
import CorredoraNav from "@/components/layout/CorredoraNav";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import InputText from "@/components/ui/InputText";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";

const VACIA: Omit<IPersonaDatos, "id"> = { nombre: "", rut: "", tipo: "natural", email: "", telefono: "", direccion: "", estadoCivil: "", profesion: "", nacionalidad: "chilena", roles: [], notas: "" };
const CAMPOS = Object.keys(VACIA) as (keyof typeof VACIA)[];

/** los datos de la persona (o en blanco) para editar */
function Formulario({ corredoraId, nombre, personaId, inicial }: { corredoraId: string; nombre: string; personaId: string; inicial: Omit<IPersonaDatos, "id"> }) {
  const router = useRouter();
  const { onSaving, adminPersonaCrear, adminPersonaEditar } = useAdmin();
  const nueva = personaId === "nueva";
  const [f, setF] = useState(inicial);
  const [forzar, setForzar] = useState(false);
  const cambio = <K extends keyof typeof VACIA>(k: K, v: (typeof VACIA)[K]) => setF((x) => ({ ...x, [k]: v }));
  const alternarRol = (r: TRolPersona) => cambio("roles", f.roles.includes(r) ? f.roles.filter((x) => x !== r) : [...f.roles, r]);
  const base = `c=${corredoraId}&n=${encodeURIComponent(nombre)}`;

  // solo se manda lo que cambió
  const cambios: IPersonaEdicion = Object.fromEntries(CAMPOS.filter((k) => JSON.stringify(f[k]) !== JSON.stringify(inicial[k])).map((k) => [k, f[k]]));
  const hayCambios = Object.keys(cambios).length > 0;

  const guardar = async () => {
    if (nueva) {
      const id = await adminPersonaCrear(corredoraId, f, forzar);
      if (id) router.replace(`/persona?${base}&p=${id}`);
    } else await adminPersonaEditar(corredoraId, personaId, cambios);
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <h2 className="text-base font-semibold">{nueva ? "Datos de la persona" : "Datos"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <InputText id="nombre" label="Nombre o razón social" value={f.nombre} onChange={(e) => cambio("nombre", e.target.value)} />
        <InputText id="rut" label="RUT" placeholder="12.345.678-5" value={f.rut} onChange={(e) => cambio("rut", e.target.value)} />
        <Select id="tipo" label="Tipo" value={f.tipo} onChange={(e) => cambio("tipo", e.target.value as "natural" | "juridica")} opciones={[["natural", "Persona natural"], ["juridica", "Empresa"]]} />
        <InputText id="email" label="Correo" type="email" value={f.email} onChange={(e) => cambio("email", e.target.value)} />
        <InputText id="telefono" label="Teléfono" value={f.telefono} onChange={(e) => cambio("telefono", e.target.value)} />
        <InputText id="direccion" label="Dirección" value={f.direccion} onChange={(e) => cambio("direccion", e.target.value)} />
        <InputText id="estadoCivil" label="Estado civil" value={f.estadoCivil} onChange={(e) => cambio("estadoCivil", e.target.value)} />
        <InputText id="profesion" label="Profesión" value={f.profesion} onChange={(e) => cambio("profesion", e.target.value)} />
        <InputText id="nacionalidad" label="Nacionalidad" value={f.nacionalidad} onChange={(e) => cambio("nacionalidad", e.target.value)} />
      </div>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <legend className="mb-1 font-medium">Roles</legend>
        {ROLES.map(([r, t]) => <label key={r} className="flex items-center gap-1.5"><input type="checkbox" checked={f.roles.includes(r)} onChange={() => alternarRol(r)} /> {t}</label>)}
      </fieldset>
      <Textarea id="notas" label="Notas" value={f.notas} onChange={(e) => cambio("notas", e.target.value)} />
      {nueva ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={forzar} onChange={(e) => setForzar(e.target.checked)} /> Crear aunque ya exista una persona parecida</label> : null}
      <div className="flex justify-end gap-2">
        {!nueva && hayCambios ? <Button label="Descartar" variant="secondary" onClick={() => setF(inicial)} /> : null}
        <Button label={onSaving ? "Guardando…" : nueva ? "Crear persona" : "Guardar cambios"} disabled={onSaving || (!nueva && !hayCambios) || !f.nombre.trim()} onClick={guardar} />
      </div>
    </div>
  );
}

function Ficha({ corredoraId, nombre, personaId }: { corredoraId: string; nombre: string; personaId: string }) {
  const router = useRouter();
  const { persona: ficha, onLoading, onSaving, error, aviso, adminPersona, adminLimpiar, adminPersonaEliminar, adminPersonaRestaurar, adminPersonaFusionar, adminPersonaQuitarVinculo } = useAdmin();
  const nueva = personaId === "nueva";
  const base = `c=${corredoraId}&n=${encodeURIComponent(nombre)}`;

  useEffect(() => {
    adminLimpiar();
    if (!nueva) void adminPersona(corredoraId, personaId);
  }, [corredoraId, personaId, nueva, adminPersona, adminLimpiar]);

  if (!nueva && (!ficha || ficha.persona.id !== personaId)) return <>{error ? <ErrorMessage message={error} /> : <Spinner />}</>;
  const p = nueva ? null : ficha!.persona;
  const eliminada = !nueva && ficha!.eliminada;

  const eliminar = async () => {
    const v = ficha!.vinculos.filter((x) => !x.eliminada).length;
    if (!confirm(`¿Eliminar a «${p!.nombre}»?${v ? `\n\nEstá vinculada a ${v} propiedad(es): se soltarán esos vínculos.` : ""}\n\nPodrás restaurarla desde «Ver eliminadas».`)) return;
    if (await adminPersonaEliminar(corredoraId, personaId, v > 0)) router.replace(`/personas?${base}`);
  };
  const fusionar = (origenId: string, destinoId: string, otro: string, aqui: boolean) => {
    if (!confirm(aqui ? `Se pasa todo lo de «${otro}» a «${p!.nombre}» (propiedades, negocios, leads, historial) y «${otro}» se da de baja.\n\n¿Fusionar?` : `Se pasa todo lo de «${p!.nombre}» a «${otro}» y «${p!.nombre}» se da de baja.\n\n¿Fusionar?`)) return;
    void adminPersonaFusionar(corredoraId, origenId, destinoId).then(() => { if (!aqui) router.replace(`/persona?${base}&p=${destinoId}`); });
  };

  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="personas" titulo={nueva ? "Nueva persona" : p!.nombre} />
      {!nueva ? (
        <div className="flex flex-wrap items-center gap-2">
          {eliminada ? <Badge tono="rojo">Eliminada</Badge> : null}
          {p!.rut ? <Badge>{p!.rut}</Badge> : <Badge tono="amarillo">Sin RUT</Badge>}
          {p!.roles.map((r) => <Badge key={r} tono="indigo">{ROL[r] ?? r}</Badge>)}
          {p!.telefono ? <span className="text-xs text-gray-500">{telefonoTxt(p!.telefono)}</span> : null}
          <span className="ml-auto flex gap-2">
            <Link href={rutaReportar({ titulo: `Problema con la persona ${p!.nombre}`, modulo: "persona", corredoraId, corredora: nombre, enlace: `/persona?${base}&p=${personaId}` })} className="rounded-md bg-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20">Reportar</Link>
            {eliminada ? <Button label="Restaurar" disabled={onSaving} onClick={() => void adminPersonaRestaurar(corredoraId, personaId)} /> : <Button label="Eliminar" variant="secondary" disabled={onSaving} onClick={eliminar} />}
          </span>
        </div>
      ) : null}
      <ErrorMessage message={error} />
      {aviso ? <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{aviso}</p> : null}

      {!nueva && !eliminada && ficha!.parecidas.length ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950">
          {ficha!.parecidas.map((x) => (
            <div key={x.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>Posible duplicada por {x.motivo}: <Link className="font-semibold underline" href={`/persona?${base}&p=${x.id}`}>{x.nombre}</Link> <span className="text-gray-600 dark:text-gray-400">{x.rut || "sin RUT"}{x.email ? ` · ${x.email}` : ""}</span></span>
              <span className="flex gap-2">
                <Button label="Absorber a la otra" variant="secondary" disabled={onSaving} onClick={() => fusionar(x.id, personaId, x.nombre, true)} />
                <Button label="Fusionar en la otra" variant="secondary" disabled={onSaving} onClick={() => fusionar(personaId, x.id, x.nombre, false)} />
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <Formulario key={nueva ? "nueva" : `${personaId}-${ficha!.persona.nombre}-${JSON.stringify(ficha!.persona)}`} corredoraId={corredoraId} nombre={nombre} personaId={personaId} inicial={p ? { ...VACIA, ...p } : VACIA} />

      {!nueva ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-2 rounded-lg border border-gray-200 p-4 dark:border-white/10">
            <h2 className="text-base font-semibold">Propiedades</h2>
            {ficha!.vinculos.length ? ficha!.vinculos.map((v) => (
              <div key={`${v.propiedadId}-${v.rol}`} className="flex items-center justify-between gap-2 text-sm">
                <span><b>{v.codigo}</b> · {v.titulo} <Badge>{ROL[v.rol] ?? v.rol}</Badge>{v.eliminada ? " (propiedad eliminada)" : ""}<div className="text-xs text-gray-500">{v.direccion}</div></span>
                <button type="button" disabled={onSaving} onClick={() => { if (confirm(`¿Quitar el vínculo como ${v.rol} de ${v.codigo}?`)) void adminPersonaQuitarVinculo(corredoraId, personaId, v.propiedadId, v.rol); }} className="text-xs font-medium text-red-600 hover:underline disabled:opacity-40">Quitar</button>
              </div>
            )) : <p className="text-sm text-gray-500">Sin propiedades vinculadas.</p>}
          </div>
          <div className="flex flex-col gap-2 rounded-lg border border-gray-200 p-4 dark:border-white/10">
            <h2 className="text-base font-semibold">Negocios y leads</h2>
            {ficha!.negocios.map((n) => <Link key={n.id} href={`/negocio?${base}&id=${encodeURIComponent(n.id)}`} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">{n.codigo || n.id} · {n.tipo} · {n.etapa} <span className="text-gray-500">({n.estado})</span></Link>)}
            {ficha!.leads.map((l) => <p key={l.id} className="text-sm">Lead {l.nombre || l.id} <span className="text-gray-500">· {l.estado} · {l.origen}</span></p>)}
            {!ficha!.negocios.length && !ficha!.leads.length ? <p className="text-sm text-gray-500">Sin negocios ni leads.</p> : null}
          </div>
        </div>
      ) : null}

      {!nueva ? (
        <div className="flex flex-col gap-1 rounded-lg border border-gray-200 p-4 dark:border-white/10">
          <h2 className="mb-1 text-base font-semibold">Historial</h2>
          {ficha!.historial.length ? ficha!.historial.map((h, n) => <p key={n} className="text-sm"><span className="text-xs text-gray-500">{fechaHora(h.fecha)}</span> · {h.texto}</p>) : <p className="text-sm text-gray-500">Sin historial.</p>}
        </div>
      ) : null}
      {onLoading ? <Spinner /> : null}
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  const p = q.get("p") ?? "";
  return c && p ? <Ficha corredoraId={c} nombre={q.get("n") ?? ""} personaId={p} /> : <p className="text-sm text-gray-500">Falta elegir la persona. <Link href="/personas" className="text-indigo-600 hover:underline">Ir a Personas</Link></p>;
}

export default function Persona() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
