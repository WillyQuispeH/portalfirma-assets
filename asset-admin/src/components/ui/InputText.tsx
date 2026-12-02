import type { InputHTMLAttributes } from "react";

interface IInputTextProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

export default function InputText({ label, id, className = "", ...resto }: IInputTextProps) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <input
        id={id}
        className={`rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm font-normal outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-white/20 ${className}`}
        {...resto}
      />
    </label>
  );
}
