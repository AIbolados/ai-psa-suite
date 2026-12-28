"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, KeyRound, Mail, ShieldCheck, UserPlus } from "lucide-react";
import type { ActionState } from "@/lib/action-state";
import { FormField, INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";
import { MIN_PASSWORD } from "@/lib/password";
import {
  actualizarParametros,
  actualizarUsuario,
  crearUsuario,
  definirClaveUsuario,
  enviarEnlaceClave,
} from "./actions";

export type UsuarioRow = {
  id: string;
  email: string;
  nombre: string | null;
  role: "admin" | "operaciones" | "administracion" | "lectura";
  activo: boolean;
  created_at: string;
};

export type ParametrosRow = {
  plazoOcDias: number;
  timezone: string;
  codigoPrefijo: string;
  moneda: string;
};

const CAMPO = `${INPUT_CLASS} text-base sm:text-sm`;

const ROLES: { value: UsuarioRow["role"]; label: string; detalle: string }[] = [
  { value: "admin", label: "Administrador (Superusuario · acceso total)", detalle: "Gestiona usuarios, configuración, borrados y todos los módulos." },
  { value: "operaciones", label: "Operaciones", detalle: "Crea y edita proyectos, bitácora, leads, clientes, documentos y tienda." },
  { value: "administracion", label: "Administración", detalle: "Gestiona clientes, OC, facturas, leads, tienda y proyectos." },
  { value: "lectura", label: "Solo lectura", detalle: "Visualiza información sin crear ni modificar registros." },
];

function Feedback({ state }: { state: ActionState }) {
  if (!state) return null;
  if (state.error) {
    return (
      <p role="alert" className="text-sm font-medium text-st-bad">
        {state.error}
      </p>
    );
  }
  if (state.ok) {
    return (
      <p className="flex items-center gap-1.5 text-sm font-medium text-st-ok">
        <CheckCircle2 size={16} className="shrink-0" aria-hidden />
        <span>{state.mensaje ?? "Cambios guardados."}</span>
      </p>
    );
  }
  return null;
}

export function CrearUsuarioForm() {
  const [state, action] = useActionState<ActionState, FormData>(crearUsuario, undefined);
  const [modo, setModo] = useState<"enlace" | "clave">("enlace");

  return (
    <section aria-labelledby="nuevo-user-h" className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="flex items-center gap-2">
        <UserPlus size={20} className="text-brand-text" aria-hidden />
        <h2 id="nuevo-user-h" className="text-lg font-semibold">
          Crear usuario
        </h2>
      </div>
      <p className="mt-1 text-sm text-muted">
        Crea cuentas nuevas con acceso inmediato al ERP. Para dar acceso total como superusuario, elige el rol Administrador.
      </p>

      <form action={action} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Nombre" htmlFor="new-nombre">
            <input id="new-nombre" name="nombre" required maxLength={120} placeholder="Ej. Sofía Morales" className={CAMPO} />
          </FormField>

          <FormField label="Correo electrónico" htmlFor="new-email">
            <input id="new-email" name="email" type="email" required maxLength={254} placeholder="nombre@empresa.cl" className={CAMPO} />
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Rol y permisos" htmlFor="new-role">
            <select id="new-role" name="role" defaultValue="admin" className={CAMPO}>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="Entrega de contraseña" htmlFor="new-modo">
            <select
              id="new-modo"
              name="modo"
              value={modo}
              onChange={(e) => setModo(e.target.value === "clave" ? "clave" : "enlace")}
              className={CAMPO}
            >
              <option value="enlace">Enviar correo para crear su clave</option>
              <option value="clave">Definir contraseña inicial ahora</option>
            </select>
          </FormField>
        </div>

        {modo === "clave" && (
          <FormField
            label="Contraseña inicial"
            htmlFor="new-password"
            hint={`Mínimo ${MIN_PASSWORD} caracteres con mayúscula, minúscula, número y signo.`}
          >
            <input id="new-password" name="password" type="password" required minLength={MIN_PASSWORD} maxLength={72} autoComplete="new-password" className={CAMPO} />
          </FormField>
        )}

        <Feedback state={state} />
        <SubmitButton pendingLabel="Creando…">Crear usuario</SubmitButton>
      </form>
    </section>
  );
}

function UsuarioCard({ u, isSelf }: { u: UsuarioRow; isSelf: boolean }) {
  const [stateEdit, actionEdit] = useActionState<ActionState, FormData>(actualizarUsuario, undefined);
  const [stateMail, actionMail] = useActionState<ActionState, FormData>(enviarEnlaceClave, undefined);
  const [statePass, actionPass] = useActionState<ActionState, FormData>(definirClaveUsuario, undefined);
  const [mostrarClave, setMostrarClave] = useState(false);

  return (
    <article className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-semibold">{u.nombre || u.email}</h3>
            {isSelf && <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand-text">Tú</span>}
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                u.activo ? "bg-st-ok/10 text-st-ok" : "bg-st-bad/10 text-st-bad"
              }`}
            >
              {u.activo ? "Activo" : "Desactivado"}
            </span>
          </div>
          <p className="truncate text-sm text-muted">{u.email}</p>
        </div>

        <form action={actionMail}>
          <input type="hidden" name="email" value={u.email} />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-gt-surface dark:hover:bg-white/5"
          >
            <Mail size={14} aria-hidden /> Enviar enlace de clave
          </button>
        </form>
      </div>

      <form action={actionEdit} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
        <input type="hidden" name="id" value={u.id} />

        <FormField label="Nombre" htmlFor={`nom-${u.id}`}>
          <input id={`nom-${u.id}`} name="nombre" defaultValue={u.nombre ?? ""} required maxLength={120} className={CAMPO} />
        </FormField>

        <FormField label="Rol" htmlFor={`rol-${u.id}`}>
          <select id={`rol-${u.id}`} name="role" defaultValue={u.role} className={CAMPO}>
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </FormField>

        <label className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium">
          <input type="checkbox" name="activo" defaultChecked={u.activo} className="size-4 accent-brand" />
          Activo
        </label>

        <SubmitButton pendingLabel="Guardando…">Guardar</SubmitButton>
      </form>

      <div className="mt-3 space-y-2">
        <Feedback state={stateEdit} />
        <Feedback state={stateMail} />
      </div>

      <div className="mt-3 border-t border-border pt-3">
        <button
          type="button"
          onClick={() => setMostrarClave((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-foreground"
        >
          <KeyRound size={14} aria-hidden />
          {mostrarClave ? "Ocultar cambio manual de contraseña" : "Definir contraseña manualmente"}
        </button>

        {mostrarClave && (
          <form action={actionPass} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
            <input type="hidden" name="id" value={u.id} />
            <div className="flex-1">
              <FormField label="Nueva contraseña directa" htmlFor={`pw-${u.id}`}>
                <input
                  id={`pw-${u.id}`}
                  name="password"
                  type="password"
                  required
                  minLength={MIN_PASSWORD}
                  maxLength={72}
                  autoComplete="new-password"
                  placeholder="Mín. 7 caracteres, mayús, minús, número y signo"
                  className={CAMPO}
                />
              </FormField>
            </div>
            <SubmitButton pendingLabel="Actualizando…">Aplicar clave</SubmitButton>
          </form>
        )}
        <div className="mt-2">
          <Feedback state={statePass} />
        </div>
      </div>
    </article>
  );
}

export function ListaUsuarios({ usuarios, myId }: { usuarios: UsuarioRow[]; myId: string }) {
  return (
    <section aria-labelledby="users-h" className="space-y-4">
      <div className="flex items-center gap-2">
        <ShieldCheck size={20} className="text-brand-text" aria-hidden />
        <h2 id="users-h" className="text-lg font-semibold">
          Usuarios autorizados ({usuarios.length})
        </h2>
      </div>
      <div className="space-y-3">
        {usuarios.map((u) => (
          <UsuarioCard key={u.id} u={u} isSelf={u.id === myId} />
        ))}
      </div>
    </section>
  );
}

export function ParametrosForm({ initial }: { initial: ParametrosRow }) {
  const [state, action] = useActionState<ActionState, FormData>(actualizarParametros, undefined);

  return (
    <section aria-labelledby="params-h" className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <h2 id="params-h" className="text-lg font-semibold">
        Parámetros del ERP
      </h2>
      <p className="mt-1 text-sm text-muted">Reglas globales aplicadas a códigos de proyecto, vencimientos, moneda y zona horaria.</p>

      <form action={action} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Plazo OC pendiente (días)" htmlFor="p-oc" hint="Entre 1 y 365 días.">
            <input id="p-oc" name="plazo_oc_dias" type="number" min={1} max={365} defaultValue={initial.plazoOcDias} required className={CAMPO} />
          </FormField>

          <FormField label="Zona horaria" htmlFor="p-tz" hint="Ej. America/Santiago">
            <input id="p-tz" name="timezone" defaultValue={initial.timezone} required maxLength={80} className={CAMPO} />
          </FormField>

          <FormField label="Prefijo de proyectos" htmlFor="p-pref" hint="2 a 5 letras mayúsculas (ej. GT).">
            <input id="p-pref" name="codigo_prefijo" defaultValue={initial.codigoPrefijo} required minLength={2} maxLength={5} className={CAMPO} />
          </FormField>

          <FormField label="Moneda" htmlFor="p-mon" hint="Código ISO de 3 letras (ej. CLP).">
            <input id="p-mon" name="moneda" defaultValue={initial.moneda} required minLength={3} maxLength={3} className={CAMPO} />
          </FormField>
        </div>

        <Feedback state={state} />
        <SubmitButton pendingLabel="Guardando…">Guardar parámetros</SubmitButton>
      </form>
    </section>
  );
}
