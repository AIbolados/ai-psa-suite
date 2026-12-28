import { describe, expect, it } from "vitest";
import {
  claveCodigo,
  construirPrompt,
  detectarFechaEncabezado,
  diaSemana,
  esTextoSimilar,
  fechaValida,
  parsearRespuesta,
  resolverTarjetas,
  tarjetaGuardarSchema,
  tarjetaSinIa,
  tarjetasSinIa,
  textoNotaLead,
  type Contexto,
} from "./nucleo";

const HOY = "2026-12-02";
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const L1 = "33333333-3333-4333-8333-333333333333";

const CTX: Contexto = {
  proyectos: [
    {
      id: P1,
      codigo: "GT-2026-035",
      nombre: "Planta Norte",
      cliente: "Acme",
      estado: "falta_oc",
      esperando_a: "Supervisor Acme",
      esperando_motivo: "Emitir OC",
      proximo_paso: "Llamar al supervisor",
      proximo_paso_fecha: "2026-12-01",
    },
    { id: P2, codigo: "GT-2026-036", nombre: "Orica centros eléctricos", cliente: "Orica", estado: "en_ejecucion", esperando_a: null, esperando_motivo: null, proximo_paso: null, proximo_paso_fecha: null },
  ],
  leads: [{ id: L1, nombre: "Colegio San José", empresa: null, etapa: "contactado", proximo_paso: "Enviar cotización", proximo_paso_fecha: "2026-12-05" }],
};

const entrada = (e: Record<string, unknown>) => parsearRespuesta(JSON.stringify({ entradas: [e] }));

describe("fechas", () => {
  it("calcula el día de la semana", () => {
    expect(diaSemana("2026-12-02")).toBe("miércoles");
    expect(diaSemana("2026-12-06")).toBe("domingo");
  });
  it("acepta fechas reales en rango y descarta el resto", () => {
    expect(fechaValida("2026-12-03", HOY)).toBe("2026-12-03");
    expect(fechaValida("2026-02-30", HOY)).toBeNull();
    expect(fechaValida("2025-01-01", HOY)).toBeNull();
    expect(fechaValida("2028-01-01", HOY)).toBeNull();
    expect(fechaValida("mañana", HOY)).toBeNull();
    expect(fechaValida(null, HOY)).toBeNull();
  });
});

describe("claveCodigo", () => {
  it("normaliza variantes del código de proyecto", () => {
    expect(claveCodigo("GT-2026-035")).toBe("GT-2026-35");
    expect(claveCodigo("gt 2026 35")).toBe("GT-2026-35");
    expect(claveCodigo("L3")).toBeNull();
  });
});

describe("construirPrompt", () => {
  it("incluye fecha, proyectos, leads y el relato", () => {
    const { usuario, sistema } = construirPrompt("Fui a Orica", CTX, HOY);
    expect(usuario).toContain("miércoles 2026-12-02");
    expect(usuario).toContain("GT-2026-035 | Planta Norte | cliente: Acme");
    expect(usuario).toContain("L1 | Colegio San José");
    expect(usuario).toContain("Fui a Orica");
    expect(sistema).toContain("JSON");
  });
});

describe("parsearRespuesta", () => {
  it("acepta JSON envuelto en bloque de código y texto extra", () => {
    const r = parsearRespuesta('Aquí va:\n```json\n{"entradas":[{"tipo":"proyecto","ref":"GT-2026-036","resumen":"Instaló centros"}]}\n```');
    expect(r).toHaveLength(1);
    expect(r[0]?.resumen).toBe("Instaló centros");
  });
  it("tolera tipos y valores raros sin fallar", () => {
    const [e] = entrada({ tipo: "PROYECTO", ref: "GT-2026-036", resumen: "  ok  ", estado: "terminado", certeza: "media", detalle: 123, esperando_a: "null" });
    expect(e?.tipo).toBe("proyecto");
    expect(e?.resumen).toBe("ok");
    expect(e?.estado).toBeNull();
    expect(e?.certeza).toBe("baja");
    expect(e?.detalle).toBe("123");
    expect(e?.esperando_a).toBeNull();
  });
  it("trunca textos largos", () => {
    const [e] = entrada({ tipo: "otro", resumen: "x".repeat(900) });
    expect(e?.resumen).toHaveLength(500);
  });
  it("falla si no hay JSON", () => {
    expect(() => parsearRespuesta("no sé")).toThrow();
    expect(() => parsearRespuesta('{"otra":1}')).toThrow();
  });
});

describe("resolverTarjetas", () => {
  it("asigna proyecto por código y conserva los pendientes no mencionados", () => {
    const [t] = resolverTarjetas(entrada({ tipo: "proyecto", ref: "GT-2026-35", resumen: "Visita a Acme", certeza: "alta" }), CTX, HOY);
    expect(t?.destino).toBe("proyecto");
    expect(t?.proyectoId).toBe(P1);
    expect(t?.esperando_a).toBe("Supervisor Acme");
    expect(t?.proximo_paso).toBe("Llamar al supervisor");
    expect(t?.proximo_paso_fecha).toBe("2026-12-01");
    expect(t?.certeza).toBe("alta");
  });
  it("reemplaza los pendientes cuando se mencionan nuevos", () => {
    const [t] = resolverTarjetas(
      entrada({ tipo: "proyecto", ref: "GT-2026-035", resumen: "x", proximo_paso: "Enviar informe", proximo_paso_fecha: "2026-12-03" }),
      CTX,
      HOY,
    );
    expect(t?.proximo_paso).toBe("Enviar informe");
    expect(t?.proximo_paso_fecha).toBe("2026-12-03");
    expect(t?.esperando_a).toBe("Supervisor Acme");
  });
  it("terminado limpia pendientes anteriores y marca ejecutado", () => {
    const [t] = resolverTarjetas(entrada({ tipo: "proyecto", ref: "GT-2026-035", resumen: "Quedó listo", terminado: true }), CTX, HOY);
    expect(t?.estado_despues).toBe("ejecutado");
    expect(t?.esperando_a).toBeNull();
    expect(t?.proximo_paso).toBeNull();
  });
  it("asigna lead por índice", () => {
    const [t] = resolverTarjetas(entrada({ tipo: "lead", ref: "L1", resumen: "Medí temperatura" }), CTX, HOY);
    expect(t?.destino).toBe("lead");
    expect(t?.leadId).toBe(L1);
    expect(t?.proximo_paso).toBe("Enviar cotización");
  });
  it("crea nuevo lead con nombre o empresa", () => {
    const [t] = resolverTarjetas(entrada({ tipo: "nuevo_lead", nuevo_lead: { nombre: null, empresa: "F Solar" }, resumen: "Evaluación" }), CTX, HOY);
    expect(t?.destino).toBe("nuevo_lead");
    expect(t?.nuevoLeadNombre).toBe("F Solar");
  });
  it("referencias inexistentes quedan sin asignar con certeza baja", () => {
    const ts = resolverTarjetas(
      parsearRespuesta(
        JSON.stringify({
          entradas: [
            { tipo: "proyecto", ref: "GT-2099-999", resumen: "a", certeza: "alta" },
            { tipo: "lead", ref: "L9", resumen: "b", certeza: "alta" },
            { tipo: "otro", resumen: "c" },
            { tipo: "nuevo_lead", nuevo_lead: null, resumen: "d" },
          ],
        }),
      ),
      CTX,
      HOY,
    );
    expect(ts.map((t) => t.destino)).toEqual(["sin_asignar", "sin_asignar", "sin_asignar", "sin_asignar"]);
    expect(ts.every((t) => t.certeza === "baja")).toBe(true);
  });
  it("descarta entradas vacías y fechas inválidas", () => {
    const ts = resolverTarjetas(
      parsearRespuesta(JSON.stringify({ entradas: [{ tipo: "otro" }, { tipo: "otro", detalle: "solo detalle", proximo_paso_fecha: "2026-13-01" }] })),
      CTX,
      HOY,
    );
    expect(ts).toHaveLength(1);
    expect(ts[0]?.resumen).toBe("solo detalle");
    expect(ts[0]?.proximo_paso_fecha).toBeNull();
  });
  it("genera claves únicas", () => {
    const ts = resolverTarjetas(parsearRespuesta(JSON.stringify({ entradas: [{ resumen: "a" }, { resumen: "b" }] })), CTX, HOY);
    expect(new Set(ts.map((t) => t.clave)).size).toBe(2);
  });
});

describe("tarjetaSinIa", () => {
  it("usa el texto completo y asigna si hay un solo código", () => {
    const t = tarjetaSinIa("Avancé en GT-2026-035. Falta la OC.", CTX);
    expect(t.destino).toBe("proyecto");
    expect(t.proyectoId).toBe(P1);
    expect(t.resumen).toBe("Avancé en GT-2026-035.");
    expect(t.detalle).toBe("Avancé en GT-2026-035. Falta la OC.");
  });
  it("queda sin asignar con varios códigos o ninguno", () => {
    expect(tarjetaSinIa("GT-2026-035 y GT-2026-036", CTX).destino).toBe("sin_asignar");
    expect(tarjetaSinIa("Fui a Orica", CTX).destino).toBe("sin_asignar");
  });
});

describe("tarjetaGuardarSchema", () => {
  const base = {
    clave: "t1",
    destino: "proyecto",
    proyectoId: P1,
    leadId: null,
    nuevoLeadNombre: null,
    nuevoLeadEmpresa: null,
    resumen: "Hecho",
    detalle: "",
    esperando_a: "",
    esperando_motivo: null,
    proximo_paso: null,
    proximo_paso_fecha: "",
    estado_despues: "",
  };
  it("acepta una tarjeta válida y convierte vacíos en null", () => {
    const r = tarjetaGuardarSchema.parse(base);
    expect(r.detalle).toBeNull();
    expect(r.proximo_paso_fecha).toBeNull();
    expect(r.estado_despues).toBeNull();
  });
  it("exige destino coherente", () => {
    expect(tarjetaGuardarSchema.safeParse({ ...base, proyectoId: null }).success).toBe(false);
    expect(tarjetaGuardarSchema.safeParse({ ...base, destino: "lead" }).success).toBe(false);
    expect(tarjetaGuardarSchema.safeParse({ ...base, destino: "nuevo_lead" }).success).toBe(false);
    expect(tarjetaGuardarSchema.safeParse({ ...base, destino: "nuevo_proyecto" }).success).toBe(false);
    expect(tarjetaGuardarSchema.safeParse({ ...base, destino: "sin_asignar" }).success).toBe(false);
  });
  it("acepta nuevo_proyecto con cliente existente o nuevo", () => {
    expect(
      tarjetaGuardarSchema.safeParse({
        ...base,
        destino: "nuevo_proyecto",
        proyectoId: null,
        clientId: P1,
        nuevoProyectoNombre: "POR1426",
      }).success,
    ).toBe(true);
    expect(
      tarjetaGuardarSchema.safeParse({
        ...base,
        destino: "nuevo_proyecto",
        proyectoId: null,
        nuevoClienteNombre: "Excon",
        nuevoProyectoNombre: "Cableado piso 2",
      }).success,
    ).toBe(true);
  });
  it("rechaza resumen vacío, fechas mal formadas y estados no permitidos", () => {
    expect(tarjetaGuardarSchema.safeParse({ ...base, resumen: "  " }).success).toBe(false);
    expect(tarjetaGuardarSchema.safeParse({ ...base, proximo_paso_fecha: "03-12-2026" }).success).toBe(false);
    expect(tarjetaGuardarSchema.safeParse({ ...base, estado_despues: "pagado" }).success).toBe(false);
    expect(tarjetaGuardarSchema.safeParse({ ...base, proyectoId: "no-uuid" }).success).toBe(false);
  });
});

describe("textoNotaLead", () => {
  it("arma la nota con detalle y espera", () => {
    expect(textoNotaLead({ resumen: "Visita", detalle: "Midió 3 salas", esperando_a: "Director", esperando_motivo: "aprobar" })).toBe(
      "Visita\n\nMidió 3 salas\n\nEsperando a: Director — aprobar",
    );
    expect(textoNotaLead({ resumen: "Visita", detalle: null, esperando_a: null, esperando_motivo: null })).toBe("Visita");
  });
});

describe("respaldo multi-línea y detección de fecha", () => {
  it("detecta fecha en encabezado tipo Actualización Jueves 10:", () => {
    expect(detectarFechaEncabezado("Actualización Jueves 10:", "2026-12-14")).toBe("2026-12-10");
  });

  it("separa viñetas, infiere estado, detalle, próximo paso y cliente", () => {
    const C1 = "44444444-4444-4111-8111-444444444444";
    const ctx: Contexto = {
      ...CTX,
      clientes: [{ id: C1, nombre: "Orica" }],
    };
    const texto = [
      "Actualización Jueves 10:",
      "- Excon - Mauricio: inicio cableado piso 2 (Supervisión 18:30 a 19:40 y 23:00 a 24:00.",
      "- Orica - POR1426: desarme de 12 centros completos, instalación 24 placas ciegas (20:15 a 22:30, pendiente rearmado",
    ].join("\n");

    const tarjetas = tarjetasSinIa(texto, ctx, "2026-12-14");
    expect(tarjetas).toHaveLength(2);

    expect(tarjetas[0]?.fecha).toBe("2026-12-10");
    expect(tarjetas[0]?.destino).toBe("nuevo_proyecto");
    expect(tarjetas[0]?.nuevoClienteNombre).toBe("Excon");
    expect(tarjetas[0]?.estado_despues).toBe("en_ejecucion");
    expect(tarjetas[0]?.detalle).toContain("Supervisión 18:30 a 19:40");

    expect(tarjetas[1]?.fecha).toBe("2026-12-10");
    expect(tarjetas[1]?.destino).toBe("nuevo_proyecto");
    expect(tarjetas[1]?.clientId).toBe(C1);
    expect(tarjetas[1]?.estado_despues).toBe("en_ejecucion");
    expect(tarjetas[1]?.proximo_paso).toBe("Rearmado");
    expect(tarjetas[1]?.detalle).toContain("20:15 a 22:30");
  });

  it("identifica un proyecto existente por tokens cuando el cliente y la obra coinciden", () => {
    const tarjetas = tarjetasSinIa(
      "- Orica - centros eléctricos: pruebas de tablero en terreno",
      { ...CTX, clientes: [{ id: "44444444-4444-4111-8111-444444444444", nombre: "Orica" }] },
      "2026-12-14",
    );
    expect(tarjetas).toHaveLength(1);
    expect(tarjetas[0]?.destino).toBe("proyecto");
    expect(tarjetas[0]?.proyectoId).toBe(P2);
  });

  it("procesa acta de Google Meet detectando fecha, filtrando ruido interno y aplicando tolerancia fonética", () => {
    expect(detectarFechaEncabezado("Reunión del 9 dic 2026 a las 20:15 GMT-03:00", "2026-12-14")).toBe("2026-12-09");
    expect(detectarFechaEncabezado("dic 9, 2026", "2026-12-14")).toBe("2026-12-09");

    const L_ELA = "55555555-5555-4111-8111-555555555555";
    const L_FF = "66666666-6666-4111-8111-666666666666";
    const C_ORICA = "44444444-4444-4111-8111-444444444444";
    const ctx: Contexto = {
      ...CTX,
      clientes: [{ id: C_ORICA, nombre: "Orica" }],
      leads: [
        ...CTX.leads,
        { id: L_ELA, nombre: "Ela", empresa: "Ela", etapa: "contactado", proximo_paso: null, proximo_paso_fecha: null },
        { id: L_FF, nombre: "FF Solar", empresa: "FF Solar", etapa: "contactado", proximo_paso: null, proximo_paso_fecha: null },
      ],
    };

    const acta = [
      "dic 9, 2026",
      "Reunión del 9 dic 2026 a las 20:15 GMT-03:00",
      "Resumen",
      "Revisión de inventario y canales de venta.",
      "Próximos pasos",
      "[Sofía Morales] Finalizar migración web: Enviar mañana la información.",
      "Detalles",
      "Se recibió la orden de compra de Ela para cámaras.",
      "Se finalizó la instalación de fibra óptica para F solar en Pirque.",
      "Pendiente orden de compra de Orica para el desarmado de 12 estaciones de trabajo.",
      "Revisa las notas de Gemini para asegurarte de que sean precisas.",
    ].join("\n");

    const tarjetas = tarjetasSinIa(acta, ctx, "2026-12-14");
    expect(tarjetas).toHaveLength(3);
    expect(tarjetas.every((t) => t.fecha === "2026-12-09")).toBe(true);
    expect(tarjetas.some((t) => t.destino === "lead" && t.leadId === L_ELA)).toBe(true);
    expect(tarjetas.some((t) => t.destino === "lead" && t.leadId === L_FF)).toBe(true);
    expect(tarjetas.some((t) => t.destino === "nuevo_proyecto" && t.clientId === C_ORICA)).toBe(true);
  });
});

describe("detección anti-duplicados", () => {
  it("compara resúmenes similares sin falsos positivos", () => {
    expect(esTextoSimilar("Desarme de 12 centros completos e instalación de 24 placas ciegas", "Desarme de 12 centros completos y 24 placas ciegas")).toBe(true);
    expect(esTextoSimilar("Inicio cableado piso 2 Mauricio", "Cotización sala de monitoreo piso 38")).toBe(false);
  });

  it("enlaza nuevo_proyecto duplicado al proyecto existente y avisa si el hito ya estaba registrado", () => {
    const C_ORICA = "44444444-4444-4111-8111-444444444444";
    const ctx: Contexto = {
      ...CTX,
      clientes: [{ id: C_ORICA, nombre: "Orica" }],
      recientes: [
        {
          tipo: "proyecto",
          destinoId: P2,
          fecha: "2026-12-10",
          resumen: "Desarme de 12 centros completos e instalación de 24 placas ciegas",
        },
      ],
    };

    const ts = resolverTarjetas(
      parsearRespuesta(
        JSON.stringify({
          entradas: [
            {
              tipo: "nuevo_proyecto",
              client_ref: "C1",
              proyecto_nombre: "Orica centros eléctricos",
              resumen: "Desarme de 12 centros completos y 24 placas ciegas",
            },
          ],
        }),
      ),
      ctx,
      "2026-12-14",
    );

    expect(ts[0]?.destino).toBe("proyecto");
    expect(ts[0]?.proyectoId).toBe(P2);
    expect(ts[0]?.yaRegistrado).toContain("Ya registrado (10-12-2026)");
  });
});
