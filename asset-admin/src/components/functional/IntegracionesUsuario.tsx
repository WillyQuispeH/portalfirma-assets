"use client";

import { useEffect, useState } from "react";
import { useSoporte } from "@/store/hooks/useSoporte.hook";
import { fechaHora } from "@/utils/formato";
import Spinner from "@/components/ui/Spinner";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import InputText from "@/components/ui/InputText";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const Tarjeta = ({ titulo, estado, children }: { titulo: string; estado: React.ReactNode; children: React.ReactNode }) => (
  <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-semibold">{titulo}</h2>
      {estado}
    </div>
    {children}
  </div>
);
const Fila = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap items-end justify-end gap-2">{children}</div>;

/** asset-admin › usuario › Integraciones: Portalfirma (su usuario y credenciales propias), WhatsApp y sus conexiones */
export default function IntegracionesUsuario({ usuarioId }: { usuarioId: string }) {
  const {
    integracionesUsuario: d, onLoading, onSaving, aviso,
    soporteIntegracionesUsuario, soportePfUsuario, soportePfCredenciales, soportePfQuitarCredenciales,
    soporteWaVincular, soporteWaDesvincular, soporteQuitarConexion,
  } = useSoporte();
  useEffect(() => { void soporteIntegracionesUsuario(usuarioId); }, [usuarioId, soporteIntegracionesUsuario]);
  if (!d || d.usuario.id !== usuarioId) return onLoading ? <Spinner /> : null;
  // el formulario se rearma con lo guardado cada vez que cambia (sin copiar estado en un efecto)
  return (
    <Formulario
      key={`${d.portalfirma.userId}|${d.whatsapp?.telefono}|${d.portalfirma.propias?.email}`}
      {...{ d, usuarioId, onSaving, aviso, soportePfUsuario, soportePfCredenciales, soportePfQuitarCredenciales, soporteWaVincular, soporteWaDesvincular, soporteQuitarConexion }}
    />
  );
}

type TAcciones = ReturnType<typeof useSoporte>;
function Formulario({ d, usuarioId, onSaving, aviso, soportePfUsuario, soportePfCredenciales, soportePfQuitarCredenciales, soporteWaVincular, soporteWaDesvincular, soporteQuitarConexion }: Pick<TAcciones, "onSaving" | "aviso" | "soportePfUsuario" | "soportePfCredenciales" | "soportePfQuitarCredenciales" | "soporteWaVincular" | "soporteWaDesvincular" | "soporteQuitarConexion"> & { d: NonNullable<TAcciones["integracionesUsuario"]>; usuarioId: string }) {
  const [userId, setUserId] = useState(d.portalfirma.userId ?? "");
  const [cred, setCred] = useState({ id: "", customerId: "", email: "", password: "" });
  const [verCred, setVerCred] = useState(false);
  const [tel, setTel] = useState(d.whatsapp?.telefono || d.usuario.telefono || "");
  const pf = d.portalfirma;
  const uuidMalo = !!userId.trim() && !UUID.test(userId.trim());
  const credOk = cred.id.trim().length >= 4 && cred.customerId.trim().length >= 8 && /@/.test(cred.email) && !!cred.password;

  return (
    <div className="flex flex-col gap-4">
      {aviso ? <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">{aviso}</p> : null}

      <Tarjeta titulo="Portalfirma" estado={pf.propias ? <Badge tono="verde">Credenciales propias</Badge> : <Badge tono={pf.corredoraConectada ? "verde" : "gris"}>{pf.corredoraConectada ? "Usa las de la corredora" : "Corredora sin conectar"}</Badge>}>
        <p className="text-sm text-gray-500">Su usuario en la cuenta de Portalfirma: con él, cada documento que envía queda a su nombre y en «Mis operaciones» ve solo los suyos. Sin usuario asignado, Asset filtra por lo que tiene registrado.</p>
        <InputText id="pf-user" label="Usuario de Portalfirma (UUID)" placeholder="7c9e6679-7425-40de-944b-e07fc1f90ae7" value={userId} onChange={(e) => setUserId(e.target.value)} />
        {uuidMalo ? <p className="text-xs text-red-600">Debe ser un UUID.</p> : null}
        <Fila>
          {pf.userId ? <Button label="Quitar" variant="secondary" disabled={onSaving} onClick={() => void soportePfUsuario(usuarioId, null)} /> : null}
          <Button label={onSaving ? "Guardando…" : "Guardar usuario"} disabled={onSaving || uuidMalo || !userId.trim() || userId.trim() === pf.userId} onClick={() => void soportePfUsuario(usuarioId, userId.trim())} />
        </Fila>

        {pf.propias ? (
          <>
            <p className="text-sm">Envía con sus propias credenciales: <b>{pf.propias.email}</b> · customer_id {pf.propias.customerId}{pf.propias.conectadoEn ? ` · desde ${fechaHora(pf.propias.conectadoEn)}` : ""}</p>
            <Fila>
              <Button label="Usar las de la corredora" variant="secondary" disabled={onSaving} onClick={() => void soportePfQuitarCredenciales(usuarioId)} />
              <Button label="Cambiar credenciales" disabled={onSaving} onClick={() => setVerCred(true)} />
            </Fila>
          </>
        ) : !verCred ? (
          <Fila><Button label="Credenciales propias" variant="secondary" onClick={() => setVerCred(true)} /></Fila>
        ) : null}
        {verCred ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <InputText id="pf-id" label="Clave «id» de la integración" value={cred.id} onChange={(e) => setCred({ ...cred, id: e.target.value })} />
            <InputText id="pf-customer" label="customer_id" value={cred.customerId} onChange={(e) => setCred({ ...cred, customerId: e.target.value })} />
            <InputText id="pf-email" label="Correo del usuario" type="email" value={cred.email} onChange={(e) => setCred({ ...cred, email: e.target.value })} />
            <InputText id="pf-pass" label="Contraseña" type="password" autoComplete="new-password" value={cred.password} onChange={(e) => setCred({ ...cred, password: e.target.value })} />
            <div className="sm:col-span-2">
              <Fila>
                <Button label="Cancelar" variant="secondary" disabled={onSaving} onClick={() => { setVerCred(false); setCred({ id: "", customerId: "", email: "", password: "" }); }} />
                <Button label={onSaving ? "Probando…" : "Probar y guardar"} disabled={onSaving || !credOk} onClick={() => void soportePfCredenciales(usuarioId, cred).then((ok) => { if (ok) { setVerCred(false); setCred({ id: "", customerId: "", email: "", password: "" }); } })} />
              </Fila>
            </div>
          </div>
        ) : null}
      </Tarjeta>

      <Tarjeta titulo="WhatsApp" estado={d.whatsapp?.activo ? <Badge tono="verde">Vinculado</Badge> : <Badge tono="gris">Sin vincular</Badge>}>
        {d.whatsapp?.activo ? (
          <p className="text-sm">Celular <b>{d.whatsapp.telefono}</b>{d.whatsapp.vinculadoEn ? ` · desde ${fechaHora(d.whatsapp.vinculadoEn)}` : ""}</p>
        ) : (
          <p className="text-sm text-gray-500">{d.whatsapp?.codigoPendiente ? `Tiene pendiente el código «${d.whatsapp.codigoPendiente}». ` : ""}Puedes vincular su celular aquí, sin que envíe el código.</p>
        )}
        <InputText id="wa-tel" label="Celular" placeholder="+56 9 1234 5678" value={tel} onChange={(e) => setTel(e.target.value)} />
        <Fila>
          {d.whatsapp?.activo ? <Button label="Desvincular" variant="secondary" disabled={onSaving} onClick={() => void soporteWaDesvincular(usuarioId)} /> : null}
          <Button label={onSaving ? "Guardando…" : d.whatsapp?.activo ? "Cambiar celular" : "Vincular"} disabled={onSaving || tel.replace(/\D/g, "").length < 8 || (d.whatsapp?.activo && tel.trim() === d.whatsapp.telefono)} onClick={() => void soporteWaVincular(usuarioId, tel.trim())} />
        </Fila>
      </Tarjeta>

      <Tarjeta titulo="Google y otras conexiones" estado={<Badge tono={d.conexiones.length ? "verde" : "gris"}>{d.conexiones.length ? `${d.conexiones.length} conectada${d.conexiones.length > 1 ? "s" : ""}` : "Ninguna"}</Badge>}>
        <p className="text-sm text-gray-500">Google (Calendar y Drive) lo conecta el usuario desde Asset, porque debe iniciar sesión con su cuenta. Aquí se ve y se puede quitar.</p>
        {d.conexiones.map((c) => (
          <div key={c.proveedor} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span><b>{c.nombre}</b>{c.cuenta ? ` · ${c.cuenta}` : ""} · {fechaHora(c.conectadoEn)} <Badge tono={c.estado === "activa" ? "verde" : "rojo"}>{c.estado}</Badge>{c.error ? <span className="text-xs text-red-600"> {c.error}</span> : null}</span>
            <Button label="Quitar" variant="secondary" disabled={onSaving} onClick={() => void soporteQuitarConexion(usuarioId, c.proveedor)} />
          </div>
        ))}
      </Tarjeta>
    </div>
  );
}
