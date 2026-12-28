"use client";

import { useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/lib/action-state";
import { FormField, INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";
import { agregarNota, analizarConIa, convertirLead, eliminarLead, registrarMensaje } from "../actions";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

function Mensaje({ state }: { state: ActionState }) {
  if (state?.error) return <p role="alert" className="text-sm font-medium text-st-bad">{state.error}</p>;
  if (state?.ok) return <p role="status" className="text-sm font-medium text-st-ok">{state.mensaje ?? "Guardado."}</p>;
  return null;
}

function useForm(action: Action, limpiar = false) {
  const [state, run] = useActionState<ActionState, FormData>(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (limpiar && state?.ok) ref.current?.reset();
  }, [state, limpiar]);
  return { state, run, ref };
}

export function NotaForm({ leadId }: { leadId: string }) {
  const { state, run, ref } = useForm(agregarNota, true);
  return (
    <form ref={ref} action={run} className="space-y-2" noValidate>
      <input type="hidden" name="lead_id" value={leadId} />
      <FormField label="Nota interna" htmlFor="n-texto">
        <textarea id="n-texto" name="texto" rows={3} maxLength={5000} required className={INPUT_CLASS} />
      </FormField>
      <div className="flex items-center gap-4">
        <SubmitButton>Agregar nota</SubmitButton>
        <Mensaje state={state} />
      </div>
    </form>
  );
}

export function MensajeForm({ leadId, canales }: { leadId: string; canales: { code: string; label: string }[] }) {
  const { state, run, ref } = useForm(registrarMensaje, true);
  return (
    <form ref={ref} action={run} className="space-y-3" noValidate>
      <input type="hidden" name="lead_id" value={leadId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Tipo" htmlFor="m-dir">
          <select id="m-dir" name="direccion" defaultValue="saliente" className={INPUT_CLASS}>
            <option value="saliente">Enviado al prospecto</option>
            <option value="interno">Comentario interno</option>
          </select>
        </FormField>
        <FormField label="Canal" htmlFor="m-canal">
          <select id="m-canal" name="canal" defaultValue="" className={INPUT_CLASS}>
            <option value="">—</option>
            {canales.map((c) => (
              <option key={c.code} value={c.code}>{c.label}</option>
            ))}
          </select>
        </FormField>
      </div>
      <FormField label="Mensaje" htmlFor="m-contenido" hint="Deja constancia de lo conversado con el prospecto. No envía el mensaje por el canal.">
        <textarea id="m-contenido" name="contenido" rows={3} maxLength={10000} required className={INPUT_CLASS} />
      </FormField>
      <div className="flex items-center gap-4">
        <SubmitButton>Registrar mensaje</SubmitButton>
        <Mensaje state={state} />
      </div>
    </form>
  );
}

export function ConvertirForm({ leadId }: { leadId: string }) {
  const { state, run } = useForm(convertirLead);
  return (
    <form action={run} className="space-y-2">
      <input type="hidden" name="id" value={leadId} />
      <SubmitButton pendingLabel="Convirtiendo…">Convertir en cliente</SubmitButton>
      <p className="text-xs text-muted">Crea la ficha del cliente (o la enlaza si ya existe por RUT o nombre) y marca el lead como ganado.</p>
      <Mensaje state={state} />
    </form>
  );
}

export function AnalizarForm({ leadId }: { leadId: string }) {
  const { state, run } = useForm(analizarConIa);
  return (
    <form action={run} className="space-y-2">
      <input type="hidden" name="id" value={leadId} />
      <SubmitButton pendingLabel="Analizando…">Analizar con IA</SubmitButton>
      <Mensaje state={state} />
    </form>
  );
}

export function EliminarLeadForm({ leadId }: { leadId: string }) {
  const { state, run } = useForm(eliminarLead);
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (!window.confirm("¿Eliminar este lead? Dejará de verse en el embudo; el historial se conserva.")) e.preventDefault();
      }}
      className="space-y-2"
    >
      <input type="hidden" name="id" value={leadId} />
      <button type="submit" className="rounded-lg border border-st-bad/40 px-4 py-2.5 text-sm font-medium text-st-bad hover:bg-st-bad/10">
        Eliminar lead
      </button>
      <Mensaje state={state} />
    </form>
  );
}
