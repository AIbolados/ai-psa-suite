"use client";

import { useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/lib/action-state";
import { FormField, INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";
import {
  actualizarCliente,
  actualizarOC,
  cambiarActivo,
  crearFactura,
  crearOC,
  eliminarCliente,
  marcarPagada,
  revertirPago,
} from "./actions";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

function Mensaje({ state }: { state: ActionState }) {
  if (state?.error)
    return (
      <p role="alert" className="text-sm font-medium text-st-bad">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p role="status" className="text-sm font-medium text-st-ok">
        Guardado.
      </p>
    );
  return null;
}

/** Formulario con estado; `limpiar` vacía los campos tras guardar (altas). */
function useForm(action: Action, limpiar = false) {
  const [state, run] = useActionState<ActionState, FormData>(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (limpiar && state?.ok) ref.current?.reset();
  }, [state, limpiar]);
  return { state, run, ref };
}

export type ClienteDatos = {
  id: string;
  nombre: string;
  rut: string | null;
  contacto_nombre: string | null;
  contacto_email: string | null;
  contacto_telefono: string | null;
  notas: string | null;
  activo: boolean;
};

export function EditarClienteForm({ cliente }: { cliente: ClienteDatos }) {
  const { state, run, ref } = useForm(actualizarCliente);
  return (
    <form ref={ref} action={run} className="grid max-w-3xl gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="id" value={cliente.id} />
      <div className="sm:col-span-2">
        <FormField label="Nombre *" htmlFor="c-nombre">
          <input id="c-nombre" name="nombre" required maxLength={200} defaultValue={cliente.nombre} className={INPUT_CLASS} />
        </FormField>
      </div>
      <FormField label="RUT" htmlFor="c-rut">
        <input id="c-rut" name="rut" maxLength={20} defaultValue={cliente.rut ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Contacto" htmlFor="c-contacto">
        <input id="c-contacto" name="contacto_nombre" maxLength={200} defaultValue={cliente.contacto_nombre ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Correo de contacto" htmlFor="c-email">
        <input id="c-email" name="contacto_email" type="email" maxLength={200} defaultValue={cliente.contacto_email ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Teléfono" htmlFor="c-tel">
        <input id="c-tel" name="contacto_telefono" type="tel" maxLength={50} defaultValue={cliente.contacto_telefono ?? ""} className={INPUT_CLASS} />
      </FormField>
      <div className="sm:col-span-2">
        <FormField label="Notas" htmlFor="c-notas">
          <textarea id="c-notas" name="notas" rows={3} maxLength={2000} defaultValue={cliente.notas ?? ""} className={INPUT_CLASS} />
        </FormField>
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <SubmitButton>Guardar cambios</SubmitButton>
        <Mensaje state={state} />
      </div>
    </form>
  );
}

export function ActivoButton({ id, activo }: { id: string; activo: boolean }) {
  const { state, run } = useForm(cambiarActivo);
  return (
    <form action={run} className="inline-flex items-center gap-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="activo" value={String(!activo)} />
      <button type="submit" className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-gt-surface">
        {activo ? "Desactivar cliente" : "Reactivar cliente"}
      </button>
      {state?.error && <Mensaje state={state} />}
    </form>
  );
}

export function EliminarClienteForm({ id, nombre }: { id: string; nombre: string }) {
  const { state, run } = useForm(eliminarCliente);
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (!window.confirm(`¿Eliminar al cliente "${nombre}"? Esta acción lo oculta de los listados.`)) e.preventDefault();
      }}
      className="inline-flex items-center gap-3"
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="rounded-lg border border-st-bad px-3 py-1.5 text-sm font-medium text-st-bad hover:bg-st-bad/10">
        Eliminar cliente
      </button>
      {state?.error && <Mensaje state={state} />}
    </form>
  );
}

export type OcDatos = { id: string; numero: string; fecha: string | null; notas: string | null };

/** Alta (sin `oc`) o edición (con `oc`) de una orden de compra. */
export function OcForm({ clientId, oc }: { clientId: string; oc?: OcDatos }) {
  const { state, run, ref } = useForm(oc ? actualizarOC : crearOC, !oc);
  const p = oc ? `oc-${oc.id}` : "oc-nueva";
  return (
    <form ref={ref} action={run} className="grid gap-3 sm:grid-cols-[1fr_9rem_2fr_auto] sm:items-end" noValidate>
      <input type="hidden" name="client_id" value={clientId} />
      {oc && <input type="hidden" name="id" value={oc.id} />}
      <FormField label="Número *" htmlFor={`${p}-numero`}>
        <input id={`${p}-numero`} name="numero" required maxLength={50} defaultValue={oc?.numero ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Fecha" htmlFor={`${p}-fecha`}>
        <input id={`${p}-fecha`} name="fecha" type="date" defaultValue={oc?.fecha ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Notas" htmlFor={`${p}-notas`}>
        <input id={`${p}-notas`} name="notas" maxLength={1000} defaultValue={oc?.notas ?? ""} className={INPUT_CLASS} />
      </FormField>
      <SubmitButton>{oc ? "Guardar" : "Agregar OC"}</SubmitButton>
      <div className="sm:col-span-4">
        <Mensaje state={state} />
      </div>
    </form>
  );
}

export function FacturaForm({ clientId }: { clientId: string }) {
  const { state, run, ref } = useForm(crearFactura, true);
  return (
    <form ref={ref} action={run} className="grid gap-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end" noValidate>
      <input type="hidden" name="client_id" value={clientId} />
      <FormField label="Número" htmlFor="f-numero" hint="Opcional: puede quedar vacío si aún no se conoce.">
        <input id="f-numero" name="numero" maxLength={50} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Fecha" htmlFor="f-fecha">
        <input id="f-fecha" name="fecha" type="date" className={INPUT_CLASS} />
      </FormField>
      <SubmitButton>Agregar factura</SubmitButton>
      <div className="sm:col-span-3">
        <Mensaje state={state} />
      </div>
    </form>
  );
}

export function PagoForm({ id, clientId, hoy }: { id: string; clientId: string; hoy: string }) {
  const { state, run } = useForm(marcarPagada);
  return (
    <form action={run} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="client_id" value={clientId} />
      <input name="fecha_pago" type="date" defaultValue={hoy} aria-label="Fecha de pago" className={`${INPUT_CLASS} w-auto py-1.5`} />
      <button type="submit" className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-gt-surface">
        Marcar pagada
      </button>
      {state?.error && <Mensaje state={state} />}
    </form>
  );
}

export function RevertirPagoForm({ id, clientId }: { id: string; clientId: string }) {
  const { state, run } = useForm(revertirPago);
  return (
    <form action={run} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="client_id" value={clientId} />
      <button type="submit" className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-gt-surface">
        Revertir a pendiente
      </button>
      {state?.error && <Mensaje state={state} />}
    </form>
  );
}
