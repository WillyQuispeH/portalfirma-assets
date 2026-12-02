"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/store/hooks/useAuth.hook";
import Sidebar from "@/components/layout/Sidebar";
import Spinner from "@/components/ui/Spinner";

/** Pone el menú y exige sesión de soporte (todo menos /login) */
export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { usuario, listo, authHidratar } = useAuth();
  const esLogin = pathname === "/login";

  useEffect(() => { void authHidratar(); }, [authHidratar]);
  useEffect(() => { if (listo && !usuario && !esLogin) router.replace("/login"); }, [listo, usuario, esLogin, router]);

  if (esLogin) return <>{children}</>;
  if (!listo || !usuario) return <div className="grid min-h-screen place-items-center"><Spinner size="lg" /></div>;
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="min-w-0 flex-1 p-6">{children}</main>
    </div>
  );
}
