import type { ReactNode } from "react";

const TONOS = {
  gris: "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300",
  verde: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  rojo: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  amarillo: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  indigo: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300",
};

export default function Badge({ children, tono = "gris" }: { children: ReactNode; tono?: keyof typeof TONOS }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONOS[tono]}`}>{children}</span>;
}
