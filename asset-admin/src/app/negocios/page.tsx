import Negocios from "@/components/functional/Negocios";

// la app entera depende de la sesión (localStorage): no hay nada que prerenderizar para navegar al instante
export const instant = false;

export default function Page() {
  return <Negocios />;
}
