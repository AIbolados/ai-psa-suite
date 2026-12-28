"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { FormField, INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";

type Opcion = { code: string; label: string };
type Persona = { id: string; nombre: string };

export type LeadDatos = {
  id?: string;
  nombre: string;
  empresa: string | null;
  email: string | null;
  telefono: string | null;
  rut: string | null;
  canal: string;
  servicio: string;
  asunto: string | null;
  mensaje: string | null;
  presupuesto: string | null;
  score: number;
  responsable_id: string | null;
  proximo_paso: string | null;
  proximo_paso_fecha: string | null;
};

export const LEAD_VACIO: LeadDatos = {
  nombre: "", empresa: null, email: null, telefono: null, rut: null, canal: "manual", servicio: "otro",
  asunto: null, mensaje: null, presupuesto: null, score: 50, responsable_id: null, proximo_paso: null, proximo_paso_fecha: null,
};

export function LeadForm({
  action,
  lead,
  canales,
  servicios,
  responsables,
  etiquetaBoton,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  lead: LeadDatos;
  canales: Opcion[];
  servicios: Opcion[];
  responsables: Persona[];
  etiquetaBoton: string;
}) {
  const [state, run] = useActionState<ActionState, FormData>(action, undefined);
  return (
    <form action={run} className="grid max-w-3xl gap-4 sm:grid-cols-2" noValidate>
      {lead.id && <input type="hidden" name="id" value={lead.id} />}
      <div className="sm:col-span-2">
        <FormField label="Nombre del contacto *" htmlFor="l-nombre">
          <input id="l-nombre" name="nombre" required maxLength={200} defaultValue={lead.nombre} className={INPUT_CLASS} />
        </FormField>
      </div>
      <FormField label="Empresa" htmlFor="l-empresa">
        <input id="l-empresa" name="empresa" maxLength={200} defaultValue={lead.empresa ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="RUT" htmlFor="l-rut">
        <input id="l-rut" name="rut" maxLength={20} defaultValue={lead.rut ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Correo" htmlFor="l-email">
        <input id="l-email" name="email" type="email" maxLength={200} defaultValue={lead.email ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Teléfono" htmlFor="l-tel">
        <input id="l-tel" name="telefono" maxLength={50} defaultValue={lead.telefono ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Canal de entrada" htmlFor="l-canal">
        <select id="l-canal" name="canal" defaultValue={lead.canal} className={INPUT_CLASS}>
          {canales.map((c) => (
            <option key={c.code} value={c.code}>{c.label}</option>
          ))}
        </select>
      </FormField>
      <FormField label="Servicio de interés" htmlFor="l-servicio">
        <select id="l-servicio" name="servicio" defaultValue={lead.servicio} className={INPUT_CLASS}>
          {servicios.map((c) => (
            <option key={c.code} value={c.code}>{c.label}</option>
          ))}
        </select>
      </FormField>
      <div className="sm:col-span-2">
        <FormField label="Asunto" htmlFor="l-asunto">
          <input id="l-asunto" name="asunto" maxLength={300} defaultValue={lead.asunto ?? ""} className={INPUT_CLASS} />
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField label="Consulta / requerimiento" htmlFor="l-mensaje">
          <textarea id="l-mensaje" name="mensaje" rows={4} maxLength={5000} defaultValue={lead.mensaje ?? ""} className={INPUT_CLASS} />
        </FormField>
      </div>
      <FormField label="Presupuesto (referencial)" htmlFor="l-presupuesto">
        <input id="l-presupuesto" name="presupuesto" maxLength={100} defaultValue={lead.presupuesto ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Puntaje (0–100)" htmlFor="l-score" hint="La IA lo recalcula al analizar el lead.">
        <input id="l-score" name="score" type="number" min={0} max={100} step={1} defaultValue={lead.score} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Responsable" htmlFor="l-resp">
        <select id="l-resp" name="responsable_id" defaultValue={lead.responsable_id ?? ""} className={INPUT_CLASS}>
          <option value="">Sin asignar</option>
          {responsables.map((p) => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </select>
      </FormField>
      <FormField label="Fecha del próximo paso" htmlFor="l-pfecha">
        <input id="l-pfecha" name="proximo_paso_fecha" type="date" defaultValue={lead.proximo_paso_fecha ?? ""} className={INPUT_CLASS} />
      </FormField>
      <div className="sm:col-span-2">
        <FormField label="Próximo paso" htmlFor="l-paso">
          <input id="l-paso" name="proximo_paso" maxLength={500} defaultValue={lead.proximo_paso ?? ""} className={INPUT_CLASS} />
        </FormField>
      </div>

      <div className="flex items-center gap-4 sm:col-span-2">
        <SubmitButton>{etiquetaBoton}</SubmitButton>
        {state?.error && (
          <p role="alert" className="text-sm font-medium text-st-bad">{state.error}</p>
        )}
        {state?.ok && (
          <p role="status" className="text-sm font-medium text-st-ok">Guardado.</p>
        )}
      </div>
    </form>
  );
}
