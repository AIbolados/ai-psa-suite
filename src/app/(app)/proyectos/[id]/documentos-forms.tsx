"use client";

import { useActionState, useRef, useState } from "react";
import type { ActionState } from "@/lib/action-state";
import { FormField, INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";
import { createClient } from "@/lib/supabase/client";
import {
  DOCUMENTOS_BUCKET,
  DOCUMENTO_ACCEPT,
  DOCUMENTO_MAX_BYTES,
  formatBytes,
  mimeDeArchivo,
  rutaDocumento,
} from "@/lib/documentos";
import type { InformeSite } from "@/lib/informe-site-tipos";
import { aplicarInformeSite, quitarDocumento, registrarDocumento } from "./actions";

const TIPO_INFORME = "informe_avance";
const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
import type { Opcion } from "./ficha-forms";

type Estado = { error?: string; ok?: boolean; mensaje?: string; avisos?: string[] };

/** Sube el archivo directo a Storage (con la sesión del usuario) y luego lo registra en el servidor. */
export function SubirDocumento({ projectId, tipos }: { projectId: string; tipos: Opcion[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [estado, setEstado] = useState<Estado>({});
  const [subiendo, setSubiendo] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const datos = new FormData(form);
    const archivo = datos.get("archivo");
    const tipo = String(datos.get("tipo") ?? "");
    const nombre = String(datos.get("nombre") ?? "").trim();

    if (!(archivo instanceof File) || archivo.size === 0) return setEstado({ error: "Selecciona un archivo." });
    if (archivo.size > DOCUMENTO_MAX_BYTES) return setEstado({ error: `El archivo supera ${formatBytes(DOCUMENTO_MAX_BYTES)}.` });
    const mime = mimeDeArchivo(archivo.name, archivo.type);
    if (!mime) return setEstado({ error: "Tipo de archivo no permitido (PDF, Word, Excel, JPG o PNG)." });
    if (!tipo) return setEstado({ error: "Elige el tipo de documento." });

    setSubiendo(true);
    setEstado({});
    // Informe del Site: se lee y valida aquí (exceljs no corre en el servidor). Si es inválido, no se sube nada.
    let informe: InformeSite | null = null;
    if (tipo === TIPO_INFORME && mime === MIME_XLSX) {
      try {
        const { InformeError, leerInformeSite } = await import("@/lib/informe-site");
        try {
          informe = await leerInformeSite(await archivo.arrayBuffer());
        } catch (e) {
          setSubiendo(false);
          return setEstado({ error: e instanceof InformeError ? `El informe no se cargó: ${e.problemas.slice(0, 5).join(" · ")}` : "No se pudo leer el Excel del informe." });
        }
      } catch {
        setSubiendo(false);
        return setEstado({ error: "No se pudo cargar el lector de informes. Recarga la página e inténtalo otra vez." });
      }
    }
    const ruta = rutaDocumento(projectId, crypto.randomUUID(), archivo.name);
    try {
      const { error } = await createClient()
        .storage.from(DOCUMENTOS_BUCKET)
        .upload(ruta, archivo, { contentType: mime, upsert: false, cacheControl: "3600" });
      if (error) {
        const denegado = /row-level security|not authorized|unauthorized/i.test(error.message);
        return setEstado({ error: denegado ? "No tienes permiso para subir documentos a este proyecto." : "No se pudo subir el archivo." });
      }

      const registro = new FormData();
      registro.set("project_id", projectId);
      registro.set("tipo", tipo);
      registro.set("nombre", nombre || archivo.name);
      registro.set("storage_path", ruta);
      registro.set("mime_type", mime);
      registro.set("size_bytes", String(archivo.size));
      const r: ActionState = await registrarDocumento(undefined, registro);
      if (r?.error) return setEstado({ error: r.error });
      form.reset();
      if (!informe) return setEstado({ ok: true });

      const { proyecto, actividades, materiales, gastos } = informe;
      const aplicar = new FormData();
      aplicar.set("project_id", projectId);
      aplicar.set("payload", JSON.stringify({ proyecto, actividades, materiales, gastos }));
      const a: ActionState = await aplicarInformeSite(undefined, aplicar);
      if (a?.error) return setEstado({ error: `Documento guardado, pero el informe NO se aplicó: ${a.error}` });
      setEstado({ ok: true, mensaje: a?.mensaje, avisos: informe.avisos });
    } catch {
      setEstado({ error: "No se pudo completar la carga. Revisa tu conexión e inténtalo otra vez." });
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={enviar} className="grid gap-4 sm:grid-cols-2">
      <FormField label="Archivo" htmlFor="doc-archivo" hint="PDF, Word, Excel, JPG o PNG · máximo 25 MB">
        <input
          id="doc-archivo"
          name="archivo"
          type="file"
          required
          accept={DOCUMENTO_ACCEPT}
          className={INPUT_CLASS}
          onChange={(ev) => {
            const f = ev.currentTarget.files?.[0];
            const nombre = formRef.current?.elements.namedItem("nombre");
            if (f && nombre instanceof HTMLInputElement && nombre.value === "") nombre.value = f.name.replace(/\.[^.]+$/, "");
          }}
        />
      </FormField>
      <FormField label="Tipo" htmlFor="doc-tipo">
        <select id="doc-tipo" name="tipo" required defaultValue="" className={INPUT_CLASS}>
          <option value="" disabled>
            Elige un tipo…
          </option>
          {tipos.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </FormField>
      <FormField label="Nombre" htmlFor="doc-nombre" hint="Cómo se verá en la lista (por defecto, el nombre del archivo)">
        <input id="doc-nombre" name="nombre" type="text" maxLength={200} className={INPUT_CLASS} />
      </FormField>
      <div className="flex items-end gap-4">
        <button
          type="submit"
          disabled={subiendo}
          className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-gt-green-dark disabled:opacity-60"
        >
          {subiendo ? "Subiendo…" : "Subir documento"}
        </button>
        {estado.error && (
          <p role="alert" className="text-sm font-medium text-st-bad">
            {estado.error}
          </p>
        )}
        {estado.ok && (
          <p role="status" className="text-sm font-medium text-st-ok">
            {estado.mensaje ?? "Documento guardado."}
          </p>
        )}
        {estado.avisos && estado.avisos.length > 0 && (
          <ul className="list-disc pl-5 text-sm text-st-warn">
            {estado.avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
      </div>
    </form>
  );
}

export function QuitarDocumento({ id, projectId, nombre }: { id: string; projectId: string; nombre: string }) {
  const [state, run] = useActionState<ActionState, FormData>(quitarDocumento, undefined);
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (!window.confirm(`¿Quitar "${nombre}" de la lista? El archivo se conserva.`)) e.preventDefault();
      }}
      className="inline-flex items-center gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="project_id" value={projectId} />
      <SubmitButton pendingLabel="Quitando…">Quitar</SubmitButton>
      {state?.error && (
        <span role="alert" className="text-xs font-medium text-st-bad">
          {state.error}
        </span>
      )}
    </form>
  );
}
