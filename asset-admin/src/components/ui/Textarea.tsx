import type { TextareaHTMLAttributes } from "react";

interface ITextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
}

export default function Textarea({ label, id, className = "", ...resto }: ITextareaProps) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <textarea
        id={id}
        className={`min-h-24 rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm font-normal outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-white/20 ${className}`}
        {...resto}
      />
    </label>
  );
}
