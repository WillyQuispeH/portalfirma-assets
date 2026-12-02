import Link from "next/link";

const SECCIONES: [string, string][] = [
  ["usuarios", "Usuarios"],
  ["propiedades", "Propiedades"],
  ["personas", "Personas"],
  ["negocios", "Negocios"],
  ["documentos", "Documentos"],
  ["plantillas", "Plantillas"],
  ["plantillas-whatsapp", "Plantillas WhatsApp"],
  ["tipos-documento", "Tipos de documento"],
  ["whatsapp", "WhatsApp"],
  ["integraciones", "Integraciones"],
];

/** el encabezado de todo lo que se mira dentro de una corredora: dónde estás y a qué otra parte de la misma corredora ir */
export default function CorredoraNav({ corredoraId, nombre, actual, titulo }: { corredoraId: string; nombre: string; actual: string; titulo: string }) {
  const q = `c=${corredoraId}&n=${encodeURIComponent(nombre)}`;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">
        <Link href="/" className="text-indigo-600 hover:underline dark:text-indigo-400">Corredoras</Link> / {nombre}
      </p>
      <h1 className="text-2xl font-bold">{titulo}</h1>
      <nav className="flex gap-1 overflow-x-auto whitespace-nowrap border-b border-gray-200 dark:border-white/10">
        {SECCIONES.map(([k, t]) => (
          <Link
            key={k}
            href={`/${k}?${q}`}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${actual === k ? "border-indigo-600 text-indigo-700 dark:text-indigo-300" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"}`}
          >
            {t}
          </Link>
        ))}
      </nav>
    </div>
  );
}
