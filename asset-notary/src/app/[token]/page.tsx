"use client";
// La página del link: la notaría ve el documento, baja el Word o el PDF de cualquier versión, sube su versión o aprueba sin
// cambios. Cerrada (el corredor marcó la final), solo queda ver y descargar. Las piezas están en components/notaria y el kit en
// components/ui.
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Aviso, Boton, Pantalla, Spinner } from "@/components/ui";
import Cabecera from "@/components/notaria/Cabecera";
import { CabeceraRevision } from "@/components/notaria/CabeceraRevision";
import Visor from "@/components/notaria/Visor";
import Acciones from "@/components/notaria/Acciones";
import Historial from "@/components/notaria/Historial";
import { ErrorApi, llamar, type Revision } from "@/lib/api";

export default function RevisionPagina() {
  const { token } = useParams<{ token: string }>();
  const [rev, setRev] = useState<Revision | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await llamar<Revision>(`/${token}`);
      setRev(r);
      setError(null);
      return r;
    } catch (e) {
      setError(e as ErrorApi);
      return null;
    }
  }, [token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- primera carga del documento
    void cargar().then((r) => r && setSel(r.versionFinal ?? r.versiones.at(-1)?.n ?? null));
  }, [cargar]);

  if (error && !rev) {
    const titulo = error.status === 410 ? "Este link ya no sirve" : error.status === 404 ? "Link no válido" : "No se pudo abrir";
    return (
      <Pantalla titulo={titulo} accion={error.status !== 404 && error.status !== 410 && <Boton onClick={() => location.reload()}>Reintentar</Boton>}>
        {error.message}
      </Pantalla>
    );
  }
  if (!rev)
    return (
      <Pantalla titulo="Cargando el documento">
        <Spinner className="mx-auto mt-2 size-5 text-muted" />
      </Pantalla>
    );

  const actual = rev.versiones.find((v) => v.n === sel) ?? rev.versiones.at(-1);
  const listo = (r: Revision, texto: string) => {
    setRev(r);
    setSel(r.versiones.at(-1)?.n ?? null);
    setAviso(texto);
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <Cabecera rev={rev} />
      <CabeceraRevision rev={rev} />
      <main className="flex min-h-0 flex-1 flex-col gap-2.5 p-2.5">
        {aviso && <Aviso tono="ok" cerrar={() => setAviso(null)}>{aviso}</Aviso>}
        <div className="grid min-h-0 flex-1 gap-2.5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-h-[480px] min-w-0 lg:min-h-0">
            {actual ? (
              <Visor token={token} v={actual} final={rev.versionFinal === actual.n} aprobada={rev.aprobadaNotaria === actual.n} />
            ) : (
              <Pantalla titulo="Sin versiones" />
            )}
          </div>
          <aside className="flex min-h-0 flex-col gap-2.5 overflow-y-auto">
            <Acciones token={token} rev={rev} listo={listo} />
            <Historial rev={rev} sel={actual?.n} elegir={setSel} />
          </aside>
        </div>
      </main>
    </div>
  );
}
