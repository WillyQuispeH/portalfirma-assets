"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/store/hooks/useAuth.hook";
import Button from "@/components/ui/Button";

// Todo lo de una corredora (usuarios, propiedades, personas, negocios, documentos, plantillas, WhatsApp, integraciones…) se ve
// dentro de ella, con sus pestañas: por eso el menú solo lleva «Corredoras» (y las incidencias, que son de soporte).
const EN_CORREDORA = /^\/(usuarios?|propiedad(es)?|personas?|negocios?|documentos?|plantillas?(-whatsapp)?|tipos-documento|whatsapp|integraciones)(\/|$)/;
const MENU = [
  { href: "/", texto: "Corredoras", activo: (p: string) => p === "/" || EN_CORREDORA.test(p) },
  { href: "/incidencias", texto: "Incidencias", activo: (p: string) => p.startsWith("/incidencia") },
  { href: "/ia", texto: "Consumo de IA", activo: (p: string) => p.startsWith("/ia") },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { usuario, authSalir } = useAuth();
  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-gray-200 bg-gray-50 p-4 dark:border-white/10 dark:bg-white/5">
      <div className="mb-6">
        <p className="text-base font-bold">Asset Admin</p>
        <p className="text-xs text-gray-500">Soporte de Portalfirma</p>
      </div>
      <nav className="flex flex-1 flex-col gap-1">
        {MENU.map((m) => (
          <Link
            key={m.href}
            href={m.href}
            className={`rounded-md px-3 py-2 text-sm font-medium ${m.activo(pathname) ? "bg-indigo-600 text-white" : "text-gray-700 hover:bg-gray-200 dark:text-gray-300 dark:hover:bg-white/10"}`}
          >
            {m.texto}
          </Link>
        ))}
      </nav>
      <div className="flex flex-col gap-2 border-t border-gray-200 pt-3 dark:border-white/10">
        <p className="truncate text-xs text-gray-500" title={usuario?.email}>{usuario?.email}</p>
        <Button label="Salir" variant="secondary" onClick={async () => { await authSalir(); router.replace("/login"); }} />
      </div>
    </aside>
  );
}
