export default function Spinner({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const tam = { sm: "size-4", md: "size-6", lg: "size-10" }[size];
  return (
    <span
      role="status"
      aria-label="Cargando"
      className={`inline-block ${tam} animate-spin rounded-full border-2 border-gray-300 border-t-indigo-600`}
    />
  );
}
