"use client";

import { useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/lib/action-state";
import { FormField, INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";
import { actualizarProyecto, borrarSeguimiento, editarSeguimiento, eliminarProyecto, registrarSeguimiento } from "./actions";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;
export type Opcion = { value: string; label: string };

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

function useForm(action: Action) {
  const [state, run] = useActionState<ActionState, FormData>(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  return { state, run, ref };
}

function Select({ id, name, opts, def, vacio }: { id: string; name: string; opts: Opcion[]; def?: string | null; vacio?: string }) {
  return (
    <select id={id} name={name} defaultValue={def ?? ""} className={INPUT_CLASS}>
      {vacio !== undefined && <option value="">{vacio}</option>}
      {opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export type ProyectoDatos = {
  id: string;
  nombre: string;
  descripcion: string | null;
  tipo_servicio: string;
  prioridad: string;
  responsable_id: string | null;
  cotizacion_nro: string | null;
  cotizacion_fecha: string | null;
  plazo_oc_dias: number;
  purchase_order_id: string | null;
  probe_nro: string | null;
  estado_ejecucion: string;
  invoice_id: string | null;
  valor_neto: number | null;
  monto_manual: boolean;
  override_cotizacion: string | null;
  override_oc: string | null;
  override_probe: string | null;
  observaciones: string | null;
};

export function ResumenForm({
  p,
  tipos,
  prioridades,
  responsables,
  ocs,
  facturas,
  ejecucion,
  docEstados,
  calculados,
  netoTexto,
}: {
  p: ProyectoDatos;
  tipos: Opcion[];
  prioridades: Opcion[];
  responsables: Opcion[];
  ocs: Opcion[];
  facturas: Opcion[];
  ejecucion: Opcion[];
  docEstados: Opcion[];
  /** Estado calculado (etiqueta) de cada etapa, mostrado junto al override. */
  calculados: { cotizacion: string; oc: string; probe: string };
  netoTexto: string;
}) {
  const { state, run, ref } = useForm(actualizarProyecto);
  const grupo = "grid gap-4 sm:grid-cols-2";
  return (
    <form ref={ref} action={run} className="space-y-8" noValidate>
      <input type="hidden" name="id" value={p.id} />

      <fieldset className={grupo}>
        <legend className="mb-2 text-sm font-semibold">Datos</legend>
        <div className="sm:col-span-2">
          <FormField label="Nombre *" htmlFor="r-nombre">
            <input id="r-nombre" name="nombre" required maxLength={300} defaultValue={p.nombre} className={INPUT_CLASS} />
          </FormField>
        </div>
        <FormField label="Tipo de servicio" htmlFor="r-tipo">
          <Select id="r-tipo" name="tipo_servicio" opts={tipos} def={p.tipo_servicio} />
        </FormField>
        <FormField label="Prioridad" htmlFor="r-prio">
          <Select id="r-prio" name="prioridad" opts={prioridades} def={p.prioridad} />
        </FormField>
        <FormField label="Responsable" htmlFor="r-resp">
          <Select id="r-resp" name="responsable_id" opts={responsables} def={p.responsable_id} vacio="Sin asignar" />
        </FormField>
        <FormField label="Estado de ejecución" htmlFor="r-ejec">
          <Select id="r-ejec" name="estado_ejecucion" opts={ejecucion} def={p.estado_ejecucion} />
        </FormField>
        <div className="sm:col-span-2">
          <FormField label="Descripción" htmlFor="r-desc">
            <textarea id="r-desc" name="descripcion" rows={3} maxLength={4000} defaultValue={p.descripcion ?? ""} className={INPUT_CLASS} />
          </FormField>
        </div>
      </fieldset>

      <fieldset className={grupo}>
        <legend className="mb-2 text-sm font-semibold">Cotización, OC y Probe</legend>
        <FormField label="N° de cotización" htmlFor="r-cot">
          <input id="r-cot" name="cotizacion_nro" maxLength={50} defaultValue={p.cotizacion_nro ?? ""} className={INPUT_CLASS} />
        </FormField>
        <FormField label="Fecha de cotización" htmlFor="r-cotf">
          <input id="r-cotf" name="cotizacion_fecha" type="date" defaultValue={p.cotizacion_fecha ?? ""} className={INPUT_CLASS} />
        </FormField>
        <FormField label="Plazo para recibir la OC (días)" htmlFor="r-plazo">
          <input id="r-plazo" name="plazo_oc_dias" type="number" min={1} max={3650} required defaultValue={p.plazo_oc_dias} className={INPUT_CLASS} />
        </FormField>
        <FormField label="Orden de compra" htmlFor="r-oc" hint="Las OC se crean en la ficha del cliente.">
          <Select id="r-oc" name="purchase_order_id" opts={ocs} def={p.purchase_order_id} vacio="Sin OC" />
        </FormField>
        <FormField label="N° de Probe" htmlFor="r-probe">
          <input id="r-probe" name="probe_nro" maxLength={50} defaultValue={p.probe_nro ?? ""} className={INPUT_CLASS} />
        </FormField>
        <FormField label="Factura" htmlFor="r-fact" hint="Las facturas se crean en la ficha del cliente.">
          <Select id="r-fact" name="invoice_id" opts={facturas} def={p.invoice_id} vacio="Sin factura" />
        </FormField>
      </fieldset>

      <fieldset className={grupo}>
        <legend className="mb-2 text-sm font-semibold">Montos</legend>
        {p.monto_manual ? (
          <p className="text-sm text-muted sm:col-span-2">
            Este proyecto tiene montos cargados manualmente (histórico): {netoTexto}. No se recalculan desde aquí.
          </p>
        ) : (
          <FormField label="Valor neto (sin IVA)" htmlFor="r-neto" hint="El IVA (19 %) y el total se calculan solos.">
            <input id="r-neto" name="valor_neto" inputMode="numeric" defaultValue={p.valor_neto === null ? "" : String(p.valor_neto)} className={INPUT_CLASS} />
          </FormField>
        )}
      </fieldset>

      <fieldset className={grupo}>
        <legend className="mb-2 text-sm font-semibold">Estado de las etapas (override manual)</legend>
        <FormField label={`Cotización — calculado: ${calculados.cotizacion}`} htmlFor="r-ov-cot">
          <Select id="r-ov-cot" name="override_cotizacion" opts={docEstados} def={p.override_cotizacion} vacio="Automático" />
        </FormField>
        <FormField label={`OC — calculado: ${calculados.oc}`} htmlFor="r-ov-oc">
          <Select id="r-ov-oc" name="override_oc" opts={docEstados} def={p.override_oc} vacio="Automático" />
        </FormField>
        <FormField label={`Probe — calculado: ${calculados.probe}`} htmlFor="r-ov-probe">
          <Select id="r-ov-probe" name="override_probe" opts={docEstados} def={p.override_probe} vacio="Automático" />
        </FormField>
        <div className="sm:col-span-2">
          <FormField label="Observaciones" htmlFor="r-obs">
            <textarea id="r-obs" name="observaciones" rows={3} maxLength={4000} defaultValue={p.observaciones ?? ""} className={INPUT_CLASS} />
          </FormField>
        </div>
      </fieldset>

      <div className="flex items-center gap-4">
        <SubmitButton>Guardar cambios</SubmitButton>
        <Mensaje state={state} />
      </div>
    </form>
  );
}

export function SeguimientoForm({
  projectId,
  responsables,
  ejecucion,
  vigente,
}: {
  projectId: string;
  responsables: Opcion[];
  ejecucion: Opcion[];
  vigente: { esperando_a: string | null; esperando_motivo: string | null; proximo_paso: string | null; proximo_paso_fecha: string | null };
}) {
  const { state, run, ref } = useForm(registrarSeguimiento);
  const key = JSON.stringify(vigente); // al guardar, los pendientes vigentes cambian y el formulario se recarga
  useEffect(() => {
    if (state?.ok) ref.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-limpiar]").forEach((el) => (el.value = ""));
  }, [state, ref]);

  return (
    <form key={key} ref={ref} action={run} className="grid gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="project_id" value={projectId} />
      <div className="sm:col-span-2">
        <FormField label="Resumen *" htmlFor="s-resumen">
          <input id="s-resumen" name="resumen" required maxLength={500} data-limpiar className={INPUT_CLASS} />
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField label="Detalle" htmlFor="s-detalle">
          <textarea id="s-detalle" name="detalle" rows={3} maxLength={4000} data-limpiar className={INPUT_CLASS} />
        </FormField>
      </div>
      <FormField label="Traspasar responsabilidad a" htmlFor="s-traspaso">
        <Select id="s-traspaso" name="traspaso_a" opts={responsables} vacio="Sin cambio" />
      </FormField>
      <FormField label="Estado de ejecución después" htmlFor="s-estado">
        <Select id="s-estado" name="estado_despues" opts={ejecucion} vacio="Sin cambio" />
      </FormField>
      <p className="text-xs text-muted sm:col-span-2">
        Pendientes vigentes: si dejas un campo vacío, queda vacío en el proyecto.
      </p>
      <FormField label="Esperando a" htmlFor="s-esperando">
        <input id="s-esperando" name="esperando_a" maxLength={200} defaultValue={vigente.esperando_a ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Motivo / qué falta" htmlFor="s-motivo">
        <input id="s-motivo" name="esperando_motivo" maxLength={500} defaultValue={vigente.esperando_motivo ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Próximo paso" htmlFor="s-paso">
        <input id="s-paso" name="proximo_paso" maxLength={500} defaultValue={vigente.proximo_paso ?? ""} className={INPUT_CLASS} />
      </FormField>
      <FormField label="Para cuándo" htmlFor="s-pasof">
        <input id="s-pasof" name="proximo_paso_fecha" type="date" defaultValue={vigente.proximo_paso_fecha ?? ""} className={INPUT_CLASS} />
      </FormField>
      <div className="flex items-center gap-4 sm:col-span-2">
        <SubmitButton>Registrar seguimiento</SubmitButton>
        <Mensaje state={state} />
      </div>
    </form>
  );
}

export function SeguimientoAcciones({
  id,
  projectId,
  resumen,
  detalle,
}: {
  id: string;
  projectId: string;
  resumen: string;
  detalle: string | null;
}) {
  const ed = useForm(editarSeguimiento);
  const del = useForm(borrarSeguimiento);
  return (
    <div className="mt-2 flex flex-wrap items-start gap-4 text-sm">
      <details>
        <summary className="cursor-pointer text-brand-text">Editar</summary>
        <form ref={ed.ref} action={ed.run} className="mt-2 w-full min-w-[20rem] space-y-2" noValidate>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="project_id" value={projectId} />
          <input name="resumen" required maxLength={500} defaultValue={resumen} aria-label="Resumen" className={INPUT_CLASS} />
          <textarea name="detalle" rows={3} maxLength={4000} defaultValue={detalle ?? ""} aria-label="Detalle" className={INPUT_CLASS} />
          <div className="flex items-center gap-3">
            <SubmitButton>Guardar</SubmitButton>
            <Mensaje state={ed.state} />
          </div>
        </form>
      </details>
      <form
        action={del.run}
        onSubmit={(e) => {
          if (!window.confirm("¿Borrar este seguimiento? No se puede deshacer.")) e.preventDefault();
        }}
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="project_id" value={projectId} />
        <button type="submit" className="text-st-bad hover:underline">
          Borrar
        </button>
        {del.state?.error && <Mensaje state={del.state} />}
      </form>
    </div>
  );
}

export function EliminarProyectoForm({ id, codigo }: { id: string; codigo: string }) {
  const { state, run } = useForm(eliminarProyecto);
  return (
    <form action={run} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="id" value={id} />
      <div className="space-y-1.5">
        <label htmlFor="del-conf" className="text-sm font-medium">
          Para eliminar, escribe el código <span className="font-mono">{codigo}</span>
        </label>
        <input id="del-conf" name="confirmacion" autoComplete="off" className={`${INPUT_CLASS} max-w-xs`} />
      </div>
      <button type="submit" className="rounded-lg border border-st-bad px-3 py-2 text-sm font-medium text-st-bad hover:bg-st-bad/10">
        Eliminar proyecto
      </button>
      {state?.error && <Mensaje state={state} />}
    </form>
  );
}
