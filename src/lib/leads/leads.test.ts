import { describe, expect, it } from "vitest";
import { ingestSchema, leadSchema, mensajeSchema, notaSchema, esEtapaAbierta } from "./schemas";
import { calcularScore, clasificarHeuristico, detectarSentimiento, extraerRut } from "./heuristica";

const base = { nombre: "Ana", canal: "web", servicio: "cctv" };

describe("leadSchema", () => {
  it("acepta lo mínimo y normaliza vacíos a null", () => {
    const r = leadSchema.parse({ ...base, empresa: "  ", email: "", score: "" });
    expect(r.empresa).toBeNull();
    expect(r.email).toBeNull();
    expect(r.score).toBe(50);
  });
  it("rechaza nombre vacío, correo inválido y puntaje fuera de rango", () => {
    expect(leadSchema.safeParse({ ...base, nombre: "  " }).success).toBe(false);
    expect(leadSchema.safeParse({ ...base, email: "no-es-correo" }).success).toBe(false);
    expect(leadSchema.safeParse({ ...base, score: "101" }).success).toBe(false);
    expect(leadSchema.safeParse({ ...base, score: "-1" }).success).toBe(false);
    expect(leadSchema.safeParse({ ...base, score: "abc" }).success).toBe(false);
  });
  it("rechaza códigos con caracteres no permitidos (canal/servicio)", () => {
    expect(leadSchema.safeParse({ ...base, canal: "Web; drop" }).success).toBe(false);
    expect(leadSchema.safeParse({ ...base, servicio: "CCTV" }).success).toBe(false);
  });
  it("valida responsable (uuid) y fecha", () => {
    expect(leadSchema.safeParse({ ...base, responsable_id: "x" }).success).toBe(false);
    expect(leadSchema.safeParse({ ...base, proximo_paso_fecha: "2026-13-45" }).success).toBe(false);
    expect(leadSchema.safeParse({ ...base, proximo_paso_fecha: "2026-12-01" }).success).toBe(true);
  });
});

describe("notaSchema y mensajeSchema", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("exigen texto y uuid", () => {
    expect(notaSchema.safeParse({ lead_id: id, texto: " " }).success).toBe(false);
    expect(notaSchema.safeParse({ lead_id: "x", texto: "hola" }).success).toBe(false);
    expect(notaSchema.safeParse({ lead_id: id, texto: "hola" }).success).toBe(true);
  });
  it("los usuarios no pueden registrar mensajes entrantes", () => {
    expect(mensajeSchema.safeParse({ lead_id: id, direccion: "entrante", contenido: "x" }).success).toBe(false);
    expect(mensajeSchema.safeParse({ lead_id: id, direccion: "saliente", contenido: "x" }).success).toBe(true);
  });
});

describe("ingestSchema", () => {
  it("usa canal web por defecto y acepta la referencia externa", () => {
    const r = ingestSchema.parse({ nombre: "Luis", referencia_externa: "chatwoot:9" });
    expect(r.canal).toBe("web");
    expect(r.referencia_externa).toBe("chatwoot:9");
  });
  it("rechaza payloads sin nombre", () => {
    expect(ingestSchema.safeParse({ email: "a@b.cl" }).success).toBe(false);
  });
});

describe("heurística", () => {
  it("extrae RUT chileno con y sin puntos", () => {
    expect(extraerRut("mi rut es 76.123.456-k gracias")).toBe("76.123.456-K");
    expect(extraerRut("12345678-9")).toBe("12345678-9");
    expect(extraerRut("sin rut")).toBeNull();
  });
  it("clasifica servicios por palabras clave", () => {
    expect(clasificarHeuristico({ mensaje: "Necesito instalar cámaras de videovigilancia" }).servicio).toBe("cctv");
    expect(clasificarHeuristico({ mensaje: "Cableado de red y fibra para la oficina" }).servicio).toBe("cableado_estructurado");
    expect(clasificarHeuristico({ mensaje: "Compra de UPS y baterías" }).servicio).toBe("respaldo_energetico");
    expect(clasificarHeuristico({ mensaje: "Control de acceso biométrico" }).servicio).toBe("control_acceso");
    expect(clasificarHeuristico({ mensaje: "Mantención mensual de equipos" }).servicio).toBe("mantenimiento_soporte");
    expect(clasificarHeuristico({ mensaje: "Hola, buenas tardes" }).servicio).toBe("otro");
  });
  it("varios servicios o 'llave en mano' → proyecto integral", () => {
    expect(clasificarHeuristico({ mensaje: "Cámaras y control de acceso" }).servicio).toBe("proyecto_integral");
    expect(clasificarHeuristico({ mensaje: "Obra llave en mano" }).servicio).toBe("proyecto_integral");
  });
  it("prioridad alta solo con urgencia", () => {
    expect(clasificarHeuristico({ mensaje: "Urgente, el servidor está caído" }).proyecto.prioridad).toBe("alta");
    expect(clasificarHeuristico({ mensaje: "Cotización de cámaras" }).proyecto.prioridad).toBe("media");
  });
  it("sentimiento", () => {
    expect(detectarSentimiento("Es inaceptable, nadie responde")).toBe("molesto");
    expect(detectarSentimiento("Quiero contratar cuanto antes")).toBe("entusiasta");
    expect(detectarSentimiento("Me parece caro, estoy comparando")).toBe("dudoso");
    expect(detectarSentimiento("Es solo una consulta")).toBe("frio");
    expect(detectarSentimiento("Buenas tardes")).toBe("neutral");
    // la urgencia no es enojo: sube la prioridad del proyecto, no el sentimiento
    expect(detectarSentimiento("Necesito cámaras urgente")).toBe("neutral");
  });
  it("el puntaje se mantiene en 0–100 y premia datos completos", () => {
    const completo = calcularScore({ email: "a@b.cl", telefono: "1", empresa: "X", presupuesto: "1M", mensaje: "x".repeat(300) }, "cctv", "entusiasta");
    const vacio = calcularScore({}, "otro", "frio");
    expect(completo).toBeGreaterThan(vacio);
    expect(completo).toBeLessThanOrEqual(100);
    expect(vacio).toBeGreaterThanOrEqual(0);
  });
});

describe("etapas", () => {
  it("ganado y descartado son cerradas", () => {
    expect(esEtapaAbierta("nuevo")).toBe(true);
    expect(esEtapaAbierta("ganado")).toBe(false);
    expect(esEtapaAbierta("descartado")).toBe(false);
  });
});
