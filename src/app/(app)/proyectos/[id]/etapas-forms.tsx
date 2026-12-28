"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";
import {
  crearEtapa,
  crearItem,
  editarItem,
  eliminarEtapa,
  eliminarItem,
  registrarAvance,
  renombrarEtapa,
} from "./actions";

type Accion = (prev: ActionState, formData: FormData) => Promise<ActionState>;

const BTN_SEC = "rounded-lg border border-border px-3 py-2 text-sm font-medium transition hover:bg-background disabled:opacity-60";

/** Formulario con su acción, mensaje de error y confirmación opcional. Los campos van como hijos. */
function Form({ accion, confirmar, className, children }: { accion: Accion; confirmar?: string; className?: string; children: React.ReactNode }) {
  const [state, run] = useActionState<ActionState, FormData>(accion, undefined);
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (confirmar && !window.confirm(confirmar)) e.preventDefault();
      }}
      className={className ?? "flex flex-wrap items-center gap-2"}
    >
      {children}
      {state?.error && (
        <span role="alert" className="text-xs font-medium text-st-bad">
          {state.error}
        </span>
      )}
    </form>
  );
}

const Ocultos = ({ projectId, id }: { projectId: string; id?: string }) => (
  <>
    <input type="hidden" name="project_id" value={projectId} />
    {id && <input type="hidden" name="id" value={id} />}
  </>
);

export function NuevaEtapa({ projectId }: { projectId: string }) {
  return (
    <Form accion={crearEtapa}>
      <Ocultos projectId={projectId} />
      <input name="nombre" required maxLength={120} placeholder="Nombre de la nueva etapa" aria-label="Nombre de la nueva etapa" className={`${INPUT_CLASS} sm:w-72`} />
      <SubmitButton pendingLabel="Agregando…">Agregar etapa</SubmitButton>
    </Form>
  );
}

export function EtapaAcciones({ projectId, etapaId, nombre, vacia }: { projectId: string; etapaId: string; nombre: string; vacia: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <details className="relative">
        <summary className={`${BTN_SEC} cursor-pointer list-none`}>Renombrar</summary>
        <div className="absolute right-0 z-10 mt-1 rounded-lg border border-border bg-card p-3 shadow-lg">
          <Form accion={renombrarEtapa}>
            <Ocultos projectId={projectId} id={etapaId} />
            <input name="nombre" required maxLength={120} defaultValue={nombre} aria-label="Nuevo nombre de la etapa" className={`${INPUT_CLASS} w-56`} />
            <SubmitButton>Guardar</SubmitButton>
          </Form>
        </div>
      </details>
      {vacia && (
        <Form accion={eliminarEtapa} confirmar={`¿Eliminar la etapa "${nombre}"?`}>
          <Ocultos projectId={projectId} id={etapaId} />
          <button type="submit" className={`${BTN_SEC} text-st-bad`}>
            Eliminar
          </button>
        </Form>
      )}
    </div>
  );
}

export function NuevoItem({ projectId, etapaId }: { projectId: string; etapaId: string | null }) {
  return (
    <Form accion={crearItem}>
      <Ocultos projectId={projectId} />
      <input type="hidden" name="phase_id" value={etapaId ?? ""} />
      <input name="descripcion" required maxLength={300} placeholder="Nuevo ítem" aria-label="Descripción del nuevo ítem" className={`${INPUT_CLASS} sm:w-80`} />
      <button type="submit" className={BTN_SEC}>
        Agregar ítem
      </button>
    </Form>
  );
}

/** Avance del ítem 0–100: un valor manual o los atajos 0 / 50 / 100. */
export function AvanceItem({ projectId, itemId, avance }: { projectId: string; itemId: string; avance: number }) {
  return (
    <Form accion={registrarAvance}>
      <Ocultos projectId={projectId} id={itemId} />
      <input
        key={avance}
        name="avance_pct"
        type="number"
        min={0}
        max={100}
        step={1}
        required
        defaultValue={avance}
        aria-label="Avance del ítem en porcentaje"
        className={`${INPUT_CLASS} w-20 tabular-nums`}
      />
      <span className="text-sm text-muted">%</span>
      <button type="submit" className={BTN_SEC}>
        Guardar
      </button>
    </Form>
  );
}

export function ItemAcciones({
  projectId,
  itemId,
  descripcion,
  etapaId,
  etapas,
}: {
  projectId: string;
  itemId: string;
  descripcion: string;
  etapaId: string | null;
  etapas: { id: string; nombre: string }[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <details className="relative">
        <summary className={`${BTN_SEC} cursor-pointer list-none`}>Editar</summary>
        <div className="absolute right-0 z-10 mt-1 w-80 rounded-lg border border-border bg-card p-3 shadow-lg">
          <Form accion={editarItem} className="space-y-2">
            <Ocultos projectId={projectId} id={itemId} />
            <input name="descripcion" required maxLength={300} defaultValue={descripcion} aria-label="Descripción del ítem" className={INPUT_CLASS} />
            <select name="phase_id" defaultValue={etapaId ?? ""} aria-label="Etapa del ítem" className={INPUT_CLASS}>
              <option value="">Sin etapa</option>
              {etapas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
            <SubmitButton>Guardar</SubmitButton>
          </Form>
        </div>
      </details>
      <Form accion={eliminarItem} confirmar={`¿Quitar el ítem "${descripcion}"?`}>
        <Ocultos projectId={projectId} id={itemId} />
        <button type="submit" className={`${BTN_SEC} text-st-bad`}>
          Quitar
        </button>
      </Form>
    </div>
  );
}
