"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Spinner from "@/components/ui/Spinner";

/** todo lo del admin vive dentro de una corredora: sin una elegida, se vuelve a la lista */
export default function IrACorredoras() {
  const router = useRouter();
  useEffect(() => { router.replace("/"); }, [router]);
  return <Spinner />;
}
