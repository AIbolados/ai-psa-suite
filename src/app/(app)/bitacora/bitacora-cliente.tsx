"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, Mic, Plus, Sparkles, Square, Trash2 } from "lucide-react";
import { INPUT_CLASS } from "@/components/form-field";
import { MAX_TEXTO, type Destino, type EstadoBitacora, type Tarjeta } from "@/lib/bitacora/nucleo";
import { guardarBitacora, interpretarBitacora } from "./actions";

type OpcionProyecto = {
  id: string;
  etiqueta: string;
  cliente: string | null;
  estado: string | null;
  esperando_a: string | null;
  esperando_motivo: string | null;
  proximo_paso: string | null;
  proximo_paso_fecha: string | null;
};
type OpcionLead = {
  id: string;
  etiqueta: string;
  empresa: string | null;
  etapa: string;
  proximo_paso: string | null;
  proximo_paso_fecha: string | null;
};
type OpcionCliente = { id: string; nombre: string };

type TarjetaUi = Tarjeta & { error?: string };

const BORRADOR_KEY = "psa:bitacora:borrador";
const CAMPO = `${INPUT_CLASS} text-base sm:text-sm`; // 16 px en móvil: iOS no hace zoom al enfocar

const ESTADOS: { value: EstadoBitacora | ""; label: string }[] = [
  { value: "", label: "Sin cambio" },
  { value: "en_ejecucion", label: "En ejecución" },
  { value: "ejecutado", label: "Ejecutado (terminado)" },
  { value: "suspendido", label: "Suspendido" },
];

// ───────────── Dictado por voz (Web Speech API; Chrome, Edge y Safari) ─────────────

type ResultadoVoz = { isFinal: boolean; 0: { transcript: string } };
type EventoVoz = { results: ArrayLike<ResultadoVoz> };
type Reconocedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: EventoVoz) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type ConstructorReconocedor = new () => Reconocedor;

function obtenerReconocedor(): ConstructorReconocedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: ConstructorReconocedor; webkitSpeechRecognition?: ConstructorReconocedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const unir = (a: string, b: string) => {
  const x = a.trimEnd();
  const y = b.trim();
  if (!y) return a;
  if (!x) return y.charAt(0).toUpperCase() + y.slice(1);
  return /[.!?]$/.test(x) ? `${x} ${y.charAt(0).toUpperCase()}${y.slice(1)}` : `${x}. ${y.charAt(0).toUpperCase()}${y.slice(1)}`;
};

const ERRORES_VOZ: Record<string, string> = {
  "not-allowed": "Permite el uso del micrófono para este sitio (candado de la barra de direcciones).",
  "service-not-allowed": "El navegador no permite el dictado. Usa el micrófono del teclado del celular.",
  "audio-capture": "No se encontró un micrófono.",
  network: "Sin conexión para el dictado. Escribe o usa el micrófono del teclado.",
};

function useDictado(onFinal: (texto: string) => void) {
  const [soportado, setSoportado] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [parcial, setParcial] = useState("");
  const [error, setError] = useState<string | null>(null);
  const activo = useRef(false);
  const rec = useRef<Reconocedor | null>(null);
  const onFinalRef = useRef(onFinal);
  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  useEffect(() => setSoportado(obtenerReconocedor() !== null), []);

  // Una sesión corta por frase (continuous = false) que se reinicia sola: evita los resultados
  // duplicados del modo continuo en Chrome para Android y los cortes por silencio.
  const iniciarSesion = useCallback(() => {
    const Ctor = obtenerReconocedor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "es-CL";
    r.continuous = false;
    r.interimResults = true;
    let final = "";
    r.onresult = (e) => {
      let fin = "";
      let inter = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (!res) continue;
        if (res.isFinal) fin += res[0].transcript;
        else inter += res[0].transcript;
      }
      final = fin;
      setParcial(inter);
    };
    r.onerror = (e) => {
      const msg = ERRORES_VOZ[e.error];
      if (msg) {
        activo.current = false;
        setError(msg);
      }
    };
    r.onend = () => {
      if (final.trim()) onFinalRef.current(final);
      final = "";
      setParcial("");
      if (activo.current) {
        try {
          iniciarSesion();
        } catch {
          activo.current = false;
          setEscuchando(false);
        }
      } else {
        setEscuchando(false);
      }
    };
    rec.current = r;
    r.start();
  }, []);

  const alternar = useCallback(() => {
    if (activo.current) {
      activo.current = false;
      rec.current?.stop();
      return;
    }
    setError(null);
    activo.current = true;
    setEscuchando(true);
    try {
      iniciarSesion();
    } catch {
      activo.current = false;
      setEscuchando(false);
      setError("No se pudo iniciar el micrófono.");
    }
  }, [iniciarSesion]);

  useEffect(
    () => () => {
      activo.current = false;
      rec.current?.abort();
    },
    [],
  );

  return { soportado, escuchando, parcial, error, alternar };
}

// ───────────── Componente ─────────────

/** Solo los campos que valida el servidor (sin error de UI ni certeza de la IA). */
const paraGuardar = (t: TarjetaUi) => ({
  clave: t.clave,
  destino: t.destino,
  proyectoId: t.proyectoId,
  leadId: t.leadId,
  clientId: t.clientId,
  nuevoClienteNombre: t.nuevoClienteNombre,
  nuevoProyectoNombre: t.nuevoProyectoNombre,
  nuevoLeadNombre: t.nuevoLeadNombre,
  nuevoLeadEmpresa: t.nuevoLeadEmpresa,
  fecha: t.fecha,
  resumen: t.resumen,
  detalle: t.detalle,
  esperando_a: t.esperando_a,
  esperando_motivo: t.esperando_motivo,
  proximo_paso: t.proximo_paso,
  proximo_paso_fecha: t.proximo_paso_fecha,
  estado_despues: t.estado_despues,
});

const valorDestino = (t: Tarjeta) =>
  t.destino === "proyecto" && t.proyectoId
    ? `p:${t.proyectoId}`
    : t.destino === "lead" && t.leadId
      ? `l:${t.leadId}`
      : t.destino === "nuevo_proyecto"
        ? "nuevo_proyecto"
        : t.destino === "nuevo_lead"
          ? "nuevo"
          : "";

export function BitacoraCliente({
  proyectos,
  leads,
  clientes,
}: {
  proyectos: OpcionProyecto[];
  leads: OpcionLead[];
  clientes: OpcionCliente[];
}) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [tarjetas, setTarjetas] = useState<TarjetaUi[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [modeloIa, setModeloIa] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [ordenando, startOrdenar] = useTransition();
  const [guardando, startGuardar] = useTransition();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const dictado = useDictado((frase) => setTexto((t) => unir(t, frase).slice(0, MAX_TEXTO)));

  // Borrador local: si se corta la señal en terreno, lo dictado no se pierde.
  const borradorListo = useRef(false);
  useEffect(() => {
    const guardado = window.localStorage.getItem(BORRADOR_KEY);
    if (guardado) setTexto(guardado.slice(0, MAX_TEXTO));
    borradorListo.current = true;
  }, []);
  useEffect(() => {
    if (!borradorListo.current) return;
    if (texto) window.localStorage.setItem(BORRADOR_KEY, texto);
    else window.localStorage.removeItem(BORRADOR_KEY);
  }, [texto]);

  const ordenar = () => {
    setError(null);
    setExito(null);
    setAviso(null);
    setModeloIa(null);
    if (dictado.escuchando) dictado.alternar();
    startOrdenar(async () => {
      const r = await interpretarBitacora(texto);
      if ("error" in r) {
        setError(r.error);
        return;
      }
      setTarjetas(r.tarjetas);
      setModeloIa(r.conIa ? (r.modelo ?? "IA") : null);
      setAviso(r.aviso ?? null);
    });
  };

  const actualizar = (clave: string, cambios: Partial<TarjetaUi>) =>
    setTarjetas((ts) =>
      ts.map((t) => {
        if (t.clave !== clave) return t;
        const limpiarDup = "resumen" in cambios || "destino" in cambios || "proyectoId" in cambios || "leadId" in cambios;
        return { ...t, ...cambios, ...(limpiarDup ? { yaRegistrado: undefined } : {}), error: undefined };
      }),
    );

  const cambiarDestino = (t: TarjetaUi, valor: string) => {
    const [tipo, id] = valor.split(":") as [string, string | undefined];
    let destino: Destino = "sin_asignar";
    const cambios: Partial<TarjetaUi> = { proyectoId: null, leadId: null, certeza: "alta" };
    if (tipo === "p" && id) {
      destino = "proyecto";
      cambios.proyectoId = id;
      const p = proyectos.find((x) => x.id === id);
      if (p && !t.esperando_a && !t.esperando_motivo) Object.assign(cambios, { esperando_a: p.esperando_a, esperando_motivo: p.esperando_motivo });
      if (p && !t.proximo_paso && !t.proximo_paso_fecha) Object.assign(cambios, { proximo_paso: p.proximo_paso, proximo_paso_fecha: p.proximo_paso_fecha });
    } else if (tipo === "l" && id) {
      destino = "lead";
      cambios.leadId = id;
      const l = leads.find((x) => x.id === id);
      if (l && !t.proximo_paso && !t.proximo_paso_fecha) Object.assign(cambios, { proximo_paso: l.proximo_paso, proximo_paso_fecha: l.proximo_paso_fecha });
    } else if (tipo === "nuevo_proyecto") {
      destino = "nuevo_proyecto";
      if (!t.estado_despues) cambios.estado_despues = "en_ejecucion";
    } else if (tipo === "nuevo") {
      destino = "nuevo_lead";
    }
    actualizar(t.clave, { ...cambios, destino });
  };

  const guardar = () => {
    setError(null);
    setExito(null);
    startGuardar(async () => {
      const r = await guardarBitacora(tarjetas.map(paraGuardar));
      if ("error" in r) {
        setError(r.error);
        return;
      }
      const porClave = new Map(r.resultados.map((x) => [x.clave, x]));
      const restantes = tarjetas.filter((t) => !porClave.get(t.clave)?.ok).map((t) => ({ ...t, error: porClave.get(t.clave)?.error ?? "No se guardó." }));
      const ok = r.resultados.filter((x) => x.ok).length;
      const avisos = r.resultados.filter((x) => x.ok && x.aviso).map((x) => x.aviso!);
      setTarjetas(restantes);
      if (ok > 0) {
        setExito(`${ok === 1 ? "Se guardó 1 registro" : `Se guardaron ${ok} registros`}.${avisos.length ? ` ${avisos.join(" ")}` : ""}`);
        router.refresh();
      }
      if (restantes.length === 0) setTexto("");
      else setError(`${restantes.length === 1 ? "Una tarjeta no se guardó" : `${restantes.length} tarjetas no se guardaron`}: revísalas abajo.`);
    });
  };

  const agregarManual = () => {
    setError(null);
    setExito(null);
    setAviso(null);
    const nueva: TarjetaUi = {
      clave: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      destino: "sin_asignar",
      proyectoId: null,
      leadId: null,
      clientId: null,
      nuevoClienteNombre: null,
      nuevoProyectoNombre: null,
      nuevoLeadNombre: null,
      nuevoLeadEmpresa: null,
      fecha: null,
      resumen: texto.trim().slice(0, 200),
      detalle: texto.trim().length > 200 ? texto.trim().slice(0, 4000) : null,
      esperando_a: null,
      esperando_motivo: null,
      proximo_paso: null,
      proximo_paso_fecha: null,
      estado_despues: null,
      certeza: "alta",
    };
    setTarjetas((ts) => [...ts, nueva]);
  };

  const ocupado = ordenando || guardando;

  return (
    <div className="min-w-0 space-y-5">
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <label htmlFor="bitacora-texto" className="text-lg font-semibold">
          ¿Qué hiciste hoy?
        </label>
        <p className="mt-1 text-sm text-muted">
          {dictado.soportado ? "Toca el micrófono y habla, o escribe." : "Escribe, o usa el micrófono del teclado de tu celular para dictar."} Ejemplo: «Fui a Orica, instalé los dos
          centros eléctricos, quedó listo. Mañana mando el informe y hay que pedirle la OC a Pedro».
        </p>

        <div className="mt-4 flex flex-col items-center gap-3 sm:flex-row sm:items-start">
          {dictado.soportado && (
            <button
              type="button"
              onClick={dictado.alternar}
              disabled={ocupado}
              aria-pressed={dictado.escuchando}
              aria-label={dictado.escuchando ? "Detener dictado" : "Dictar con el micrófono"}
              className={`flex size-20 shrink-0 items-center justify-center rounded-full text-white shadow-lg transition focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-gt-yellow disabled:opacity-50 ${
                dictado.escuchando ? "animate-pulse bg-st-bad" : "bg-brand hover:bg-gt-green-dark"
              }`}
            >
              {dictado.escuchando ? <Square size={30} fill="currentColor" aria-hidden /> : <Mic size={36} aria-hidden />}
            </button>
          )}
          <div className="min-w-0 w-full">
            <textarea
              id="bitacora-texto"
              ref={textareaRef}
              value={texto}
              onChange={(e) => setTexto(e.target.value.slice(0, MAX_TEXTO))}
              rows={6}
              disabled={ocupado}
              placeholder="Hoy fui a…"
              className={`${CAMPO} min-h-40 leading-relaxed`}
            />
            <div className="mt-1 flex justify-between gap-2 text-xs text-muted" aria-live="polite">
              <span className="min-w-0 truncate italic">{dictado.escuchando ? dictado.parcial || "Escuchando…" : ""}</span>
              <span className="shrink-0">
                {texto.length}/{MAX_TEXTO}
              </span>
            </div>
          </div>
        </div>

        {dictado.error && (
          <p role="alert" className="mt-2 text-sm text-st-bad">
            {dictado.error}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={ordenar}
            disabled={ocupado || texto.trim().length < 3}
            className="flex min-w-[11rem] flex-1 items-center justify-center gap-2 rounded-lg bg-brand px-5 py-3 text-base font-semibold text-white transition hover:bg-gt-green-dark disabled:opacity-50 sm:flex-none"
          >
            {ordenando ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <Sparkles size={20} aria-hidden />}
            {ordenando ? "Ordenando…" : tarjetas.length ? "Ordenar de nuevo" : "Ordenar con IA"}
          </button>
          <button
            type="button"
            onClick={agregarManual}
            disabled={ocupado}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-border px-4 py-3 text-sm font-medium hover:bg-gt-surface disabled:opacity-50 dark:hover:bg-white/5"
          >
            <Plus size={16} aria-hidden />
            Registro manual
          </button>
          {texto && !ocupado && (
            <button
              type="button"
              onClick={() => {
                setTexto("");
                setTarjetas([]);
                textareaRef.current?.focus();
              }}
              className="rounded-lg border border-border px-4 py-3 text-sm font-medium hover:bg-gt-surface dark:hover:bg-white/5"
            >
              Borrar
            </button>
          )}
        </div>
      </section>

      <div aria-live="polite" className="space-y-2">
        {exito && (
          <p className="flex items-center gap-2 rounded-lg bg-st-ok/10 px-4 py-3 text-sm font-medium text-st-ok">
            <CheckCircle2 size={18} aria-hidden /> {exito}
          </p>
        )}
        {error && (
          <p role="alert" className="flex items-center gap-2 rounded-lg bg-st-bad/10 px-4 py-3 text-sm font-medium text-st-bad">
            <AlertTriangle size={18} aria-hidden /> {error}
          </p>
        )}
        {aviso && <p className="rounded-lg bg-st-warn/10 px-4 py-3 text-sm text-st-warn">{aviso}</p>}
      </div>

      {tarjetas.length > 0 && (
        <section aria-labelledby="revisar-h" className="space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="revisar-h" className="text-lg font-semibold">
                  Revisa antes de guardar ({tarjetas.length})
                </h2>
                <p className="text-sm text-muted">Corrige lo que no esté bien. Nada se guarda hasta que toques «Guardar todo».</p>
              </div>
              {modeloIa && (
                <span className="rounded-full bg-brand/10 px-2.5 py-1 text-xs font-medium text-brand-text">
                  IA: {modeloIa}
                </span>
              )}
            </div>
            <ResumenClasificacion tarjetas={tarjetas} />
          </div>

          {tarjetas.map((t, i) => (
            <TarjetaEditable
              key={t.clave}
              numero={i + 1}
              t={t}
              proyectos={proyectos}
              leads={leads}
              clientes={clientes}
              deshabilitada={ocupado}
              onDestino={(v) => cambiarDestino(t, v)}
              onCambio={(c) => actualizar(t.clave, c)}
              onQuitar={() => setTarjetas((ts) => ts.filter((x) => x.clave !== t.clave))}
            />
          ))}

          <div className="sticky bottom-20 z-10 lg:bottom-4">
            <button
              type="button"
              onClick={guardar}
              disabled={ocupado}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gt-ink px-5 py-4 text-base font-semibold text-white shadow-xl transition hover:opacity-90 disabled:opacity-60 dark:bg-gt-yellow dark:text-gt-ink"
            >
              {guardando ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <CheckCircle2 size={20} aria-hidden />}
              {guardando ? "Guardando…" : `Guardar todo (${tarjetas.length})`}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function ResumenClasificacion({ tarjetas }: { tarjetas: TarjetaUi[] }) {
  const counts = {
    proyecto: tarjetas.filter((t) => t.destino === "proyecto").length,
    nuevo_proyecto: tarjetas.filter((t) => t.destino === "nuevo_proyecto").length,
    lead: tarjetas.filter((t) => t.destino === "lead").length,
    nuevo_lead: tarjetas.filter((t) => t.destino === "nuevo_lead").length,
    sin_asignar: tarjetas.filter((t) => t.destino === "sin_asignar").length,
    duplicados: tarjetas.filter((t) => Boolean(t.yaRegistrado)).length,
  };
  const items: { label: string; n: number; cls: string }[] = [
    { label: "Proyectos existentes", n: counts.proyecto, cls: "bg-st-ok/10 text-st-ok" },
    { label: "Proyectos nuevos a crear", n: counts.nuevo_proyecto, cls: "bg-brand/10 text-brand-text" },
    { label: "Leads existentes", n: counts.lead, cls: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
    { label: "Leads nuevos a crear", n: counts.nuevo_lead, cls: "bg-st-warn/10 text-st-warn" },
    { label: "Falta asignar", n: counts.sin_asignar, cls: "bg-st-bad/10 text-st-bad" },
    { label: "Posibles duplicados", n: counts.duplicados, cls: "bg-st-warn/15 text-st-warn" },
  ].filter((x) => x.n > 0);

  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((it) => (
        <span key={it.label} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${it.cls}`}>
          {it.n} {it.label}
        </span>
      ))}
    </div>
  );
}

const BADGE_DESTINO: Record<Destino, { titulo: string; cls: string }> = {
  proyecto: { titulo: "Proyecto existente", cls: "bg-st-ok/10 text-st-ok" },
  nuevo_proyecto: { titulo: "Nuevo proyecto (se creará al guardar)", cls: "bg-brand/10 text-brand-text" },
  lead: { titulo: "Lead existente", cls: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  nuevo_lead: { titulo: "Nuevo lead (se creará al guardar)", cls: "bg-st-warn/10 text-st-warn" },
  sin_asignar: { titulo: "Sin asignar", cls: "bg-st-bad/10 text-st-bad" },
};

function TarjetaEditable({
  numero,
  t,
  proyectos,
  leads,
  clientes,
  deshabilitada,
  onDestino,
  onCambio,
  onQuitar,
}: {
  numero: number;
  t: TarjetaUi;
  proyectos: OpcionProyecto[];
  leads: OpcionLead[];
  clientes: OpcionCliente[];
  deshabilitada: boolean;
  onDestino: (valor: string) => void;
  onCambio: (c: Partial<TarjetaUi>) => void;
  onQuitar: () => void;
}) {
  const [verTodos, setVerTodos] = useState(false);
  const id = (campo: string) => `${t.clave}-${campo}`;
  const dudosa = t.destino === "sin_asignar" || t.certeza === "baja" || Boolean(t.yaRegistrado);
  const texto = (v: string) => (v.trim() === "" ? null : v);
  const esProyecto = t.destino === "proyecto" || t.destino === "nuevo_proyecto";
  const mostrarDetalle = verTodos || Boolean(t.detalle);
  const mostrarEspera = verTodos || Boolean(t.esperando_a || t.esperando_motivo);
  const mostrarPaso = verTodos || Boolean(t.proximo_paso || t.proximo_paso_fecha);
  const mostrarFechaReg = esProyecto && (verTodos || Boolean(t.fecha));
  const mostrarEstado = esProyecto && (verTodos || Boolean(t.estado_despues));

  const proySel = t.destino === "proyecto" && t.proyectoId ? proyectos.find((p) => p.id === t.proyectoId) : undefined;
  const leadSel = t.destino === "lead" && t.leadId ? leads.find((l) => l.id === t.leadId) : undefined;
  const cliSel = t.destino === "nuevo_proyecto" && t.clientId ? clientes.find((c) => c.id === t.clientId) : undefined;
  const badge = BADGE_DESTINO[t.destino];

  return (
    <article
      aria-label={`Registro ${numero}`}
      className={`rounded-xl border bg-card p-4 sm:p-5 ${t.error ? "border-st-bad" : dudosa ? "border-st-warn" : "border-border"}`}
    >
      <fieldset disabled={deshabilitada} className="min-w-0 space-y-4">
        {t.yaRegistrado && !t.error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-st-warn/10 px-3 py-2 text-xs text-st-warn">
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle size={14} className="shrink-0" aria-hidden />
              Posible duplicado: {t.yaRegistrado}
            </span>
            <button
              type="button"
              onClick={onQuitar}
              className="rounded border border-st-warn/40 px-2 py-0.5 font-semibold hover:bg-st-warn/15"
            >
              Descartar
            </button>
          </div>
        )}
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0 w-full space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-muted">#{numero}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>{badge.titulo}</span>
              {proySel?.cliente && (
                <span className="text-xs text-muted">
                  Cliente: <strong className="font-medium text-foreground">{proySel.cliente}</strong>
                  {proySel.estado ? ` · Estado: ${proySel.estado}` : ""}
                </span>
              )}
              {leadSel && (
                <span className="text-xs text-muted">
                  Prospecto: <strong className="font-medium text-foreground">{leadSel.empresa}</strong>
                  {` · Etapa: ${leadSel.etapa}`}
                </span>
              )}
              {t.destino === "nuevo_proyecto" && (
                <span className="text-xs text-muted">
                  {cliSel ? (
                    <>
                      Cliente existente: <strong className="font-medium text-foreground">{cliSel.nombre}</strong>
                    </>
                  ) : t.nuevoClienteNombre ? (
                    <>
                      Cliente nuevo a crear: <strong className="font-medium text-foreground">{t.nuevoClienteNombre}</strong>
                    </>
                  ) : null}
                </span>
              )}
            </div>
            <label htmlFor={id("destino")} className="sr-only">
              ¿A qué corresponde?
            </label>
            <select id={id("destino")} value={valorDestino(t)} onChange={(e) => onDestino(e.target.value)} className={`${CAMPO} max-w-full`}>
              <option value="">— Elige un proyecto, lead o acción nueva —</option>
              <optgroup label="Proyectos activos">
                {proyectos.map((p) => (
                  <option key={p.id} value={`p:${p.id}`}>
                    {p.etiqueta}
                  </option>
                ))}
              </optgroup>
              {leads.length > 0 && (
                <optgroup label="Leads abiertos">
                  {leads.map((l) => (
                    <option key={l.id} value={`l:${l.id}`}>
                      {l.etiqueta}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="nuevo_proyecto">+ Crear proyecto nuevo</option>
              <option value="nuevo">+ Cliente o prospecto nuevo (crear lead)</option>
            </select>
            {dudosa && !t.error && (
              <p className="flex items-center gap-1.5 text-sm text-st-warn">
                <AlertTriangle size={14} aria-hidden /> Revisa que el destino sea el correcto.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onQuitar}
            aria-label={`Quitar registro ${numero}`}
            className="mt-7 rounded-lg p-2.5 text-muted transition hover:bg-st-bad/10 hover:text-st-bad"
          >
            <Trash2 size={20} aria-hidden />
          </button>
        </div>

        {t.destino === "nuevo_proyecto" && (
          <div className="grid gap-3 rounded-lg border border-border/80 bg-gt-surface/50 p-3 sm:grid-cols-2 dark:bg-white/5">
            <div className="space-y-1.5">
              <label htmlFor={id("np-cli")} className="text-sm font-medium">
                Cliente del proyecto
              </label>
              <select
                id={id("np-cli")}
                value={t.clientId ?? "__nuevo__"}
                onChange={(e) =>
                  onCambio(e.target.value === "__nuevo__" ? { clientId: null } : { clientId: e.target.value, nuevoClienteNombre: null })
                }
                className={`${CAMPO} max-w-full`}
              >
                <option value="__nuevo__">+ Crear cliente nuevo</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            {!t.clientId && (
              <div className="space-y-1.5">
                <label htmlFor={id("np-clinom")} className="text-sm font-medium">
                  Nombre del nuevo cliente
                </label>
                <input
                  id={id("np-clinom")}
                  value={t.nuevoClienteNombre ?? ""}
                  onChange={(e) => onCambio({ nuevoClienteNombre: texto(e.target.value) })}
                  maxLength={200}
                  placeholder="Ej. Excon"
                  className={CAMPO}
                />
              </div>
            )}
            <div className={`space-y-1.5 ${t.clientId ? "" : "sm:col-span-2"}`}>
              <label htmlFor={id("np-nom")} className="text-sm font-medium">
                Nombre de la obra / proyecto
              </label>
              <input
                id={id("np-nom")}
                value={t.nuevoProyectoNombre ?? ""}
                onChange={(e) => onCambio({ nuevoProyectoNombre: texto(e.target.value) })}
                maxLength={200}
                placeholder="Ej. POR1426 - Desarme de centros"
                className={CAMPO}
              />
            </div>
          </div>
        )}

        {t.destino === "nuevo_lead" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor={id("nl-nombre")} className="text-sm font-medium">
                Nombre (persona o empresa)
              </label>
              <input id={id("nl-nombre")} value={t.nuevoLeadNombre ?? ""} onChange={(e) => onCambio({ nuevoLeadNombre: texto(e.target.value) })} maxLength={200} className={CAMPO} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={id("nl-empresa")} className="text-sm font-medium">
                Empresa
              </label>
              <input id={id("nl-empresa")} value={t.nuevoLeadEmpresa ?? ""} onChange={(e) => onCambio({ nuevoLeadEmpresa: texto(e.target.value) })} maxLength={200} className={CAMPO} />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor={id("resumen")} className="text-sm font-medium">
            Qué se hizo
          </label>
          <input id={id("resumen")} value={t.resumen} onChange={(e) => onCambio({ resumen: e.target.value })} maxLength={500} required className={CAMPO} />
        </div>

        {mostrarDetalle && (
          <div className="space-y-1.5">
            <label htmlFor={id("detalle")} className="text-sm font-medium">
              Detalle / horarios
            </label>
            <textarea id={id("detalle")} value={t.detalle ?? ""} onChange={(e) => onCambio({ detalle: texto(e.target.value) })} maxLength={4000} rows={2} className={CAMPO} />
          </div>
        )}

        {(mostrarEspera || mostrarPaso || mostrarFechaReg || mostrarEstado) && (
          <div className="grid gap-3 sm:grid-cols-2">
            {mostrarEstado && (
              <div className="space-y-1.5">
                <label htmlFor={id("estado")} className="text-sm font-medium">
                  Estado del trabajo
                </label>
                <select
                  id={id("estado")}
                  value={t.estado_despues ?? ""}
                  onChange={(e) => onCambio({ estado_despues: (e.target.value || null) as EstadoBitacora | null })}
                  className={CAMPO}
                >
                  {ESTADOS.map((e) => (
                    <option key={e.value} value={e.value}>
                      {e.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {mostrarFechaReg && (
              <div className="space-y-1.5">
                <label htmlFor={id("freg")} className="text-sm font-medium">
                  Fecha del seguimiento
                </label>
                <input id={id("freg")} type="date" value={t.fecha ?? ""} onChange={(e) => onCambio({ fecha: texto(e.target.value) })} className={CAMPO} />
              </div>
            )}
            {mostrarPaso && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor={id("paso")} className="text-sm font-medium">
                    Próximo paso
                  </label>
                  <input id={id("paso")} value={t.proximo_paso ?? ""} onChange={(e) => onCambio({ proximo_paso: texto(e.target.value) })} maxLength={500} className={CAMPO} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={id("fecha")} className="text-sm font-medium">
                    Para cuándo
                  </label>
                  <input id={id("fecha")} type="date" value={t.proximo_paso_fecha ?? ""} onChange={(e) => onCambio({ proximo_paso_fecha: texto(e.target.value) })} className={CAMPO} />
                </div>
              </>
            )}
            {mostrarEspera && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor={id("esperando")} className="text-sm font-medium">
                    Esperando a
                  </label>
                  <input id={id("esperando")} value={t.esperando_a ?? ""} onChange={(e) => onCambio({ esperando_a: texto(e.target.value) })} maxLength={200} placeholder="Nadie" className={CAMPO} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={id("motivo")} className="text-sm font-medium">
                    Qué falta
                  </label>
                  <input id={id("motivo")} value={t.esperando_motivo ?? ""} onChange={(e) => onCambio({ esperando_motivo: texto(e.target.value) })} maxLength={500} className={CAMPO} />
                </div>
              </>
            )}
          </div>
        )}

        <div>
          <button
            type="button"
            onClick={() => setVerTodos((v) => !v)}
            className="text-xs font-medium text-brand-text hover:underline"
          >
            {verTodos ? "Ocultar campos opcionales vacíos" : "+ Editar detalle, fecha, espera o próximo paso"}
          </button>
        </div>

        {t.error && (
          <p role="alert" className="text-sm font-medium text-st-bad">
            {t.error}
          </p>
        )}
      </fieldset>
    </article>
  );
}
