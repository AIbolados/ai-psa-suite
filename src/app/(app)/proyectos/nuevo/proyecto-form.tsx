"use client";

import { useActionState } from "react";
import { crearProyecto } from "../actions";
import type { ActionState } from "@/lib/action-state";
import { FormField, INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";

type Opcion = { value: string; label: string };

export function ProyectoForm({
  clientes,
  clienteInicial,
  tipos,
  prioridades,
  responsables,
  prioridadInicial,
}: {
  clientes: Opcion[];
  clienteInicial: string;
  tipos: Opcion[];
  prioridades: Opcion[];
  responsables: Opcion[];
  prioridadInicial: string;
}) {
  const [state, action] = useActionState<ActionState, FormData>(crearProyecto, undefined);
  const select = (name: string, id: string, opts: Opcion[], def = "", vacio?: string) => (
    <select id={id} name={name} defaultValue={def} className={INPUT_CLASS}>
      {vacio !== undefined && <option value="">{vacio}</option>}
      {opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );

  return (
    <form action={action} className="grid max-w-3xl gap-5 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2">
        <FormField label="Cliente *" htmlFor="client_id">
          {select("client_id", "client_id", clientes, clienteInicial, "Selecciona un cliente")}
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField label="Nombre del proyecto *" htmlFor="nombre">
          <input id="nombre" name="nombre" required maxLength={300} className={INPUT_CLASS} />
        </FormField>
      </div>
      <FormField label="Tipo de servicio" htmlFor="tipo_servicio">
        {select("tipo_servicio", "tipo_servicio", tipos, tipos.find((t) => t.value === "otro")?.value ?? tipos[0]?.value)}
      </FormField>
      <FormField label="Prioridad" htmlFor="prioridad">
        {select("prioridad", "prioridad", prioridades, prioridadInicial)}
      </FormField>
      <FormField label="Responsable" htmlFor="responsable_id">
        {select("responsable_id", "responsable_id", responsables, "", "Sin asignar")}
      </FormField>
      <FormField label="Valor neto (sin IVA)" htmlFor="valor_neto" hint="El IVA (19 %) y el total se calculan solos.">
        <input id="valor_neto" name="valor_neto" inputMode="numeric" placeholder="1.234.567" className={INPUT_CLASS} />
      </FormField>
      <FormField label="N° de cotización" htmlFor="cotizacion_nro">
        <input id="cotizacion_nro" name="cotizacion_nro" maxLength={50} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Fecha de cotización" htmlFor="cotizacion_fecha">
        <input id="cotizacion_fecha" name="cotizacion_fecha" type="date" className={INPUT_CLASS} />
      </FormField>
      <div className="sm:col-span-2">
        <FormField label="Descripción" htmlFor="descripcion">
          <textarea id="descripcion" name="descripcion" rows={3} maxLength={4000} className={INPUT_CLASS} />
        </FormField>
      </div>
      {state?.error && (
        <p role="alert" className="text-sm font-medium text-st-bad sm:col-span-2">
          {state.error}
        </p>
      )}
      <div className="sm:col-span-2">
        <SubmitButton>Crear proyecto</SubmitButton>
      </div>
    </form>
  );
}
