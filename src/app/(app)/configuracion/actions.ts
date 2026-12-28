"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { mensajeError } from "@/lib/parse";
import { motivoClaveInvalida } from "@/lib/password";
import { uuid } from "@/lib/schemas/cliente";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionState } from "@/lib/action-state";

const SIN_PERMISO: ActionState = { error: "Solo un administrador puede realizar esta acción." };
const ROLES = ["admin", "operaciones", "administracion", "lectura"] as const;

const crearUsuarioSchema = z.object({
  email: z.string().trim().toLowerCase().email("Ingresa un correo válido.").max(254),
  nombre: z.string().trim().min(2, "Ingresa el nombre.").max(120),
  role: z.enum(ROLES, { message: "Rol inválido." }),
  modo: z.enum(["enlace", "clave"]),
  password: z.string().optional(),
});

const actualizarUsuarioSchema = z.object({
  id: uuid,
  nombre: z.string().trim().min(2, "Ingresa el nombre.").max(120),
  role: z.enum(ROLES, { message: "Rol inválido." }),
  activo: z.boolean(),
});

const definirClaveSchema = z.object({
  id: uuid,
  password: z.string().min(1, "Ingresa la nueva contraseña.").max(72),
});

const parametrosSchema = z.object({
  plazo_oc_dias: z.coerce.number().int().min(1, "Debe ser entre 1 y 365.").max(365, "Debe ser entre 1 y 365."),
  timezone: z.string().trim().min(3, "Zona horaria inválida.").max(80),
  codigo_prefijo: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,5}$/, "El prefijo debe tener entre 2 y 5 letras."),
  moneda: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "La moneda debe ser un código ISO de 3 letras (ej. CLP)."),
});

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://app.example.com").replace(/\/+$/, "");
}

function claveAleatoria(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("") + "!Aa1";
}

function refrescarConfiguracion() {
  revalidatePath("/configuracion");
  revalidatePath("/", "layout");
}

export async function crearUsuario(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSessionProfile();
  if (!s.isAdmin) return SIN_PERMISO;

  const parsed = crearUsuarioSchema.safeParse({
    email: formData.get("email"),
    nombre: formData.get("nombre"),
    role: formData.get("role"),
    modo: formData.get("modo") || "enlace",
    password: formData.get("password")?.toString(),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos del usuario." };

  const { email, nombre, role, modo, password } = parsed.data;
  if (modo === "clave") {
    const motivo = motivoClaveInvalida(password ?? "");
    if (motivo) return { error: motivo };
  }

  const admin = createAdminClient();
  const { data: creado, error: errAuth } = await admin.auth.admin.createUser({
    email,
    password: modo === "clave" ? password! : claveAleatoria(),
    email_confirm: true,
    app_metadata: { role },
    user_metadata: { nombre },
  });

  if (errAuth || !creado.user) {
    const msg = errAuth?.message?.toLowerCase() ?? "";
    if (msg.includes("already") || msg.includes("registered")) {
      return { error: "Ya existe un usuario registrado con ese correo." };
    }
    return { error: "No se pudo crear el usuario en Supabase Auth." };
  }

  // Asegura la sincronización en public.profiles por si el trigger usó valores por defecto.
  await admin
    .from("profiles")
    .update({ nombre, role, activo: true })
    .eq("id", creado.user.id);

  if (modo === "enlace") {
    const { error: errMail } = await admin.auth.resetPasswordForEmail(email, {
      redirectTo: `${appBaseUrl()}/establecer-clave`,
    });
    refrescarConfiguracion();
    if (errMail) {
      return {
        ok: true,
        mensaje: `Usuario ${email} creado, pero no se pudo enviar el correo. Puedes definir su clave manualmente abajo.`,
      };
    }
    return { ok: true, mensaje: `Usuario ${email} creado y correo enviado a su bandeja.` };
  }

  refrescarConfiguracion();
  return { ok: true, mensaje: `Usuario ${email} creado con acceso inmediato.` };
}

export async function actualizarUsuario(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSessionProfile();
  if (!s.isAdmin) return SIN_PERMISO;

  const parsed = actualizarUsuarioSchema.safeParse({
    id: formData.get("id"),
    nombre: formData.get("nombre"),
    role: formData.get("role"),
    activo: formData.get("activo") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };

  const { id, nombre, role, activo } = parsed.data;

  // Actualiza primero public.profiles con sesión de usuario para respetar RLS y trg_profiles_keep_admin.
  const { data: updated, error } = await s.supabase
    .from("profiles")
    .update({ nombre, role, activo })
    .eq("id", id)
    .select("id");

  if (error) {
    if (error.code === "23514" || error.message.includes("administrador activo")) {
      return { error: "Debe existir al menos un administrador activo en el ERP." };
    }
    return { error: mensajeError(error.code) };
  }
  if (!updated?.length) return { error: "Usuario no encontrado." };

  const admin = createAdminClient();
  await admin.auth.admin.updateUserById(id, {
    app_metadata: { role },
    user_metadata: { nombre },
  });

  refrescarConfiguracion();
  return { ok: true, mensaje: "Permisos y perfil actualizados." };
}

export async function enviarEnlaceClave(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSessionProfile();
  if (!s.isAdmin) return SIN_PERMISO;

  const email = z.string().trim().toLowerCase().email().safeParse(formData.get("email"));
  if (!email.success) return { error: "Correo inválido." };

  const admin = createAdminClient();
  const { error } = await admin.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${appBaseUrl()}/establecer-clave`,
  });
  if (error) return { error: "No se pudo enviar el enlace. Verifica el límite de correos de Supabase o define una clave directa." };
  return { ok: true, mensaje: `Enlace para establecer contraseña enviado a ${email.data}.` };
}

export async function definirClaveUsuario(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSessionProfile();
  if (!s.isAdmin) return SIN_PERMISO;

  const parsed = definirClaveSchema.safeParse({
    id: formData.get("id"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };

  const motivo = motivoClaveInvalida(parsed.data.password);
  if (motivo) return { error: motivo };

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(parsed.data.id, {
    password: parsed.data.password,
    email_confirm: true,
  });
  if (error) return { error: "No se pudo actualizar la contraseña." };
  return { ok: true, mensaje: "Contraseña actualizada. El usuario ya puede ingresar." };
}

export async function actualizarParametros(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSessionProfile();
  if (!s.isAdmin) return SIN_PERMISO;

  const parsed = parametrosSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los parámetros." };

  const updates: { key: string; value: number | string }[] = [
    { key: "plazo_oc_dias", value: parsed.data.plazo_oc_dias },
    { key: "timezone", value: parsed.data.timezone },
    { key: "codigo_prefijo", value: parsed.data.codigo_prefijo },
    { key: "moneda", value: parsed.data.moneda },
  ];

  for (const item of updates) {
    const { error } = await s.supabase
      .from("app_settings")
      .update({ value: item.value })
      .eq("key", item.key);
    if (error) {
      return { error: error.message || mensajeError(error.code) };
    }
  }

  refrescarConfiguracion();
  return { ok: true, mensaje: "Parámetros generales guardados." };
}
