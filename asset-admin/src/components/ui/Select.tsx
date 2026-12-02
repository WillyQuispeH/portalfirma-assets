import type { SelectHTMLAttributes } from "react";

interface ISelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  opciones: [string, string][];
}

export default function Select({ label, id, opciones, className = "", ...resto }: ISelectProps) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <select
        id={id}
        className={`rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm font-normal outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-white/20 dark:[&>option]:bg-gray-900 ${className}`}
        {...resto}
      >
        {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}
