import Usuario from "@/components/functional/Usuario";

// la app entera depende de la sesión (localStorage): no hay nada que prerenderizar para navegar al instante
export const instant = false;

export default function Page() {
  return <Usuario />;
}
