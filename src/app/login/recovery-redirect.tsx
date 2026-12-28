"use client";

import { useEffect } from "react";

/** Los correos enviados desde el panel de Supabase redirigen a la raíz: reenvía el enlace de recuperación. */
export function RecoveryRedirect() {
  useEffect(() => {
    if (window.location.hash.includes("type=recovery")) {
      window.location.replace(`/establecer-clave${window.location.hash}`);
    }
  }, []);
  return null;
}
