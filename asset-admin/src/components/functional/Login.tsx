"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/store/hooks/useAuth.hook";
import InputText from "@/components/ui/InputText";
import Button from "@/components/ui/Button";
import ErrorMessage from "@/components/ui/ErrorMessage";

export default function Login() {
  const router = useRouter();
  const { authIngresar, onLoading, error } = useAuth();
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (await authIngresar(email, clave)) router.replace("/");
  };

  return (
    <div className="grid min-h-screen place-items-center p-6">
      <form onSubmit={enviar} className="flex w-full max-w-sm flex-col gap-4 rounded-xl border border-gray-200 p-6 shadow-sm dark:border-white/10">
        <div>
          <h1 className="text-xl font-bold">Asset Admin</h1>
          <p className="text-sm text-gray-500">Soporte de Portalfirma: entra con tu cuenta de Asset.</p>
        </div>
        <InputText id="email" label="Correo" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <InputText id="clave" label="Clave" type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
        <ErrorMessage message={error} />
        <Button label={onLoading ? "Entrando…" : "Entrar"} type="submit" disabled={onLoading} />
      </form>
    </div>
  );
}
