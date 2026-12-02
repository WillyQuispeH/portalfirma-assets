import type { ButtonHTMLAttributes } from "react";

interface IButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: "primary" | "secondary" | "ghost";
}

const VARIANTES = {
  primary: "bg-indigo-600 text-white hover:bg-indigo-500",
  secondary: "bg-gray-200 text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20",
  ghost: "bg-transparent text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10",
};

export default function Button({ label, variant = "primary", className = "", ...resto }: IButtonProps) {
  return (
    <button
      type="button"
      className={`rounded-md px-3.5 py-2 text-sm font-semibold transition disabled:cursor-default disabled:opacity-50 ${VARIANTES[variant]} ${className}`}
      {...resto}
    >
      {label}
    </button>
  );
}
