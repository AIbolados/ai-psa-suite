import { NextResponse, type NextRequest } from "next/server";
import { ingestSchema } from "@/lib/leads/schemas";
import { ingestarLead } from "@/lib/leads/servicio";

// Entrada pública de leads (formulario web, Chatwoot, Google Ads…). No usa la sesión del ERP:
// se autentica con un secreto compartido (LEADS_INGEST_SECRET, secreto del Worker).
// Falla cerrado: sin secreto configurado, o con uno distinto, responde 401.

export const dynamic = "force-dynamic";

const MAX_BYTES = 64 * 1024;

/** Comparación en tiempo constante (evita ataques de temporización). */
function igual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export async function POST(request: NextRequest) {
  const secreto = process.env.LEADS_INGEST_SECRET;
  const recibido = request.headers.get("x-ingest-secret") ?? request.nextUrl.searchParams.get("token");
  if (!secreto || secreto.length < 24 || !recibido || !igual(recibido, secreto)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const largo = Number(request.headers.get("content-length") ?? 0);
  if (largo > MAX_BYTES) return NextResponse.json({ error: "Payload demasiado grande" }, { status: 413 });

  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(await request.text());
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = ingestSchema.safeParse(cuerpo);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" }, { status: 400 });
  }

  try {
    const { leadId, creado } = await ingestarLead(parsed.data);
    return NextResponse.json({ ok: true, lead_id: leadId, creado }, { status: creado ? 201 : 200 });
  } catch (e) {
    console.error("[leads/ingest]", e instanceof Error ? e.message : "error");
    return NextResponse.json({ error: "No se pudo registrar el lead" }, { status: 500 });
  }
}
