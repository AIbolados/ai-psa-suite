"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { MIN_PASSWORD, motivoClaveInvalida } from "@/lib/password";

const INPUT = "w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm";

type Sesion = "verificando" | "lista" | "invalida";

function mensajeErrorClave(err: { code?: string; status?: number; message?: string }): string {
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  if (code === "same_password" || msg.includes("different from the old password")) {
    return "La nueva contraseña debe ser distinta a la que ya tenías. Si ya la recuerdas, puedes ingresar directo en /login.";
  }
  if (code === "weak_password" || msg.includes("weak") || msg.includes("password should")) {
    return "La contraseña es muy débil o común según la política de seguridad. Usa al menos 8 caracteres combinando letras, números y signos.";
  }
  if (code === "session_not_found" || err.status === 401 || err.status === 403 || msg.includes("session") || msg.includes("jwt")) {
    return "La sesión del enlace expiró. Pide un enlace nuevo e inténtalo otra vez.";
  }
  return `No se pudo guardar la contraseña (${code || err.status || "error"}). Pide un enlace nuevo e inténtalo otra vez.`;
}

export function ClaveForm() {
  const [sesion, setSesion] = useState<Sesion>("verificando");
  const [motivo, setMotivo] = useState<string>();
  const [error, setError] = useState<string>();
  const [guardando, setGuardando] = useState(false);

  // El enlace del correo puede venir en hash (#access_token=...&refresh_token=...) o PKCE (?code=...).
  useEffect(() => {
    const supabase = createClient();
    let activo = true;
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => {
      if (activo && s) setSesion("lista");
    });

    const query = new URLSearchParams(window.location.search);
    const code = query.get("code");
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    setMotivo(hash.get("error_code") ?? query.get("error_code") ?? undefined);
    if (window.location.hash || code) history.replaceState(null, "", window.location.pathname);

    const abrir = code
      ? supabase.auth.exchangeCodeForSession(code)
      : accessToken && refreshToken
        ? supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
        : supabase.auth.getSession();
    abrir.then(({ data: d }) => {
      if (activo && !d.session) setSesion("invalida");
    });

    return () => {
      activo = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const clave = String(f.get("password") ?? "");
    const motivo = motivoClaveInvalida(clave);
    if (motivo) return setError(motivo);
    if (clave !== String(f.get("confirm") ?? "")) return setError("Las contraseñas no coinciden.");

    setGuardando(true);
    setError(undefined);
    const { error: err } = await createClient().auth.updateUser({ password: clave });
    if (err) {
      setGuardando(false);
      return setError(mensajeErrorClave(err));
    }
    window.location.assign("/"); // navegación completa: el servidor lee la sesión recién guardada
  }

  if (sesion === "verificando") return <p className="text-sm text-muted">Verificando enlace…</p>;
  if (sesion === "invalida")
    return (
      <p role="alert" className="text-sm font-medium text-st-bad">
        El enlace venció o ya fue usado{motivo === "otp_expired" ? " (algunos correos abren los enlaces automáticamente antes que tú)" : ""}. Pide uno nuevo al administrador.
      </p>
    );

  return (
    <form onSubmit={enviar} className="space-y-5" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="password" className="text-sm font-medium">
          Nueva contraseña
        </label>
        <input id="password" name="password" type="password" autoComplete="new-password" required className={INPUT} />
        <p className="text-xs text-muted">
          Mínimo {MIN_PASSWORD} caracteres, con mayúscula, minúscula, número y signo.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="confirm" className="text-sm font-medium">
          Repite la contraseña
        </label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required className={INPUT} />
      </div>

      {error && (
        <p role="alert" className="text-sm font-medium text-st-bad">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={guardando}
        className="w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-gt-green-dark disabled:opacity-60"
      >
        {guardando ? "Guardando…" : "Guardar y entrar"}
      </button>
    </form>
  );
}
