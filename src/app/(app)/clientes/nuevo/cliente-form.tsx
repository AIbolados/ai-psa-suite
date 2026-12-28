"use client";

import { useActionState } from "react";
import { crearCliente } from "../actions";
import type { ActionState } from "@/lib/action-state";
import { FormField, INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";

export function ClienteForm() {
  const [state, action] = useActionState<ActionState, FormData>(crearCliente, undefined);

  return (
    <form action={action} className="max-w-xl space-y-5" noValidate>
      <FormField label="Nombre *" htmlFor="nombre">
        <input id="nombre" name="nombre" required maxLength={200} className={INPUT_CLASS} />
      </FormField>
      <FormField label="RUT" htmlFor="rut">
        <input id="rut" name="rut" maxLength={20} className={INPUT_CLASS} />
      </FormField>
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField label="Contacto" htmlFor="contacto_nombre">
          <input id="contacto_nombre" name="contacto_nombre" maxLength={200} className={INPUT_CLASS} />
        </FormField>
        <FormField label="Teléfono" htmlFor="contacto_telefono">
          <input id="contacto_telefono" name="contacto_telefono" type="tel" maxLength={50} className={INPUT_CLASS} />
        </FormField>
      </div>
      <FormField label="Correo de contacto" htmlFor="contacto_email">
        <input id="contacto_email" name="contacto_email" type="email" maxLength={200} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Notas" htmlFor="notas">
        <textarea id="notas" name="notas" rows={3} maxLength={2000} className={INPUT_CLASS} />
      </FormField>

      {state?.error && (
        <p role="alert" className="text-sm font-medium text-st-bad">
          {state.error}
        </p>
      )}
      <SubmitButton>Crear cliente</SubmitButton>
    </form>
  );
}
