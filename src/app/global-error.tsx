"use client";

import { useEffect } from "react";

const RELOAD_KEY = "psa:chunk-reloaded";

function esErrorDeVersion(err: Error): boolean {
  const msg = `${err.name} ${err.message}`.toLowerCase();
  return msg.includes("chunkloaderror") || msg.includes("loading chunk") || msg.includes("failed to fetch dynamically imported module");
}

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (esErrorDeVersion(error) && !window.sessionStorage.getItem(RELOAD_KEY)) {
      window.sessionStorage.setItem(RELOAD_KEY, "1");
      window.location.reload();
    }
  }, [error]);

  return (
    <html lang="es">
      <body className="flex min-h-dvh items-center justify-center bg-[#f4f7f4] p-6 text-[#0d141a]">
        <div className="w-full max-w-md rounded-xl border border-[#dfe5df] bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-semibold">Se actualizó la aplicación</h1>
          <p className="mt-2 text-sm text-[#545454]">
            Ocurrió un error al cargar la versión en caché. Recarga la página para continuar con la última versión del ERP.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#00832f] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#00782a]"
            >
              Recargar ERP
            </button>
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-lg border border-[#dfe5df] px-4 py-2.5 text-sm font-medium"
            >
              Reintentar
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
