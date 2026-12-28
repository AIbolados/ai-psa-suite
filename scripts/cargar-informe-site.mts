// Carga manual del "Informe completo" del Site a un proyecto (misma lógica que la subida de documentos).
//   node --experimental-strip-types --no-warnings scripts/cargar-informe-site.mts ARCHIVO.xlsx --proyecto GT-2026-035            # dry-run (revierte)
//   node --experimental-strip-types --no-warnings scripts/cargar-informe-site.mts ARCHIVO.xlsx --proyecto GT-2026-035 --aplicar  # confirma
// Usa SUPABASE_ACCESS_TOKEN (y SUPABASE_PROJECT_REF si existe) de .env.local sin imprimirlos.
// Qué borra: solo filas origen='informe' del mismo proyecto que ya no vengan en el archivo. Nunca el presupuesto.
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { InformeError, leerInformeSite } from "../src/lib/informe-site.ts";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const iProy = args.indexOf("--proyecto");
const codigo = iProy >= 0 ? args[iProy + 1] : undefined;
const archivo = args.find((a, i) => !a.startsWith("--") && i !== iProy + 1);
const aplicar = args.includes("--aplicar");
if (!archivo || !codigo || !/^GT-\d{4}-\d{3}$/.test(codigo)) {
  console.error("Uso: cargar-informe-site.mts ARCHIVO.xlsx --proyecto GT-AAAA-NNN [--aplicar]");
  process.exit(2);
}

const env: Record<string, string> = {};
for (const l of readFileSync(resolve(RAIZ, ".env.local"), "utf8").split("\n")) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l.trim());
  if (m) env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
}
const token = env.SUPABASE_ACCESS_TOKEN;
const ref = env.SUPABASE_PROJECT_REF ?? "bssxshgrvgmnjxqkrhum";
if (!token) {
  console.error("Falta SUPABASE_ACCESS_TOKEN en .env.local");
  process.exit(2);
}

async function sql(query: string): Promise<{ ok: boolean; cuerpo: unknown }> {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "ai-psa-suite-cli" },
    body: JSON.stringify({ query }),
  });
  const t = await r.text();
  let cuerpo: unknown = t;
  try {
    cuerpo = JSON.parse(t);
  } catch {
    /* texto */
  }
  return { ok: r.ok, cuerpo };
}

let informe;
try {
  informe = await leerInformeSite(new Uint8Array(readFileSync(archivo)));
} catch (e) {
  if (e instanceof InformeError) {
    console.error("Informe inválido:\n - " + e.problemas.join("\n - "));
    process.exit(1);
  }
  throw e;
}
console.log(
  `Informe de "${informe.proyecto}" (export ${informe.fechaExport ?? "s/f"}): ${informe.actividades.length} actividades, ${informe.materiales.length} materiales, ${informe.gastos.length} gastos`,
);
for (const a of informe.avisos) console.log("  aviso:", a);

const { actividades, materiales, gastos } = informe;
const payload = JSON.stringify({ actividades, materiales, gastos });
if (payload.includes("$inf$")) {
  console.error("Payload con delimitador reservado.");
  process.exit(1);
}
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

// Bloque común: valida proyecto y vínculo con el Site, y aplica el informe en una transacción.
const cuerpo = `
declare v_id uuid; v_ext text; r jsonb; v_previas integer;
begin
  select id, codigo_externo into v_id, v_ext from public.projects where codigo = ${lit(codigo)} and deleted_at is null;
  if v_id is null then raise exception 'ERR: proyecto % no existe', ${lit(codigo)}; end if;
  if v_ext is null then
    update public.projects set codigo_externo = ${lit(informe.proyecto)} where id = v_id;
  elsif lower(btrim(v_ext)) <> lower(btrim(${lit(informe.proyecto)})) then
    raise exception 'ERR: el proyecto está vinculado a %, el informe es de %', v_ext, ${lit(informe.proyecto)};
  end if;
  select count(*) into v_previas from public.project_items where project_id = v_id and origen = 'informe';
  r := public.aplicar_informe_site(v_id, $inf$${payload}$inf$::jsonb) || jsonb_build_object('filas_informe_previas', v_previas);`;

const resumen = `(select row_to_json(i)::text from public.v_project_informe i where i.project_id = v_id)`;
const query = aplicar
  ? `do $do$ ${cuerpo} end $do$; select i.* from public.v_project_informe i where i.project_id = (select id from public.projects where codigo = ${lit(codigo)});`
  : `do $do$ ${cuerpo} raise exception 'DRY_RUN % %', r::text, ${resumen}; end $do$;`;

const res = await sql(query);
if (aplicar) {
  console.log(res.ok ? "APLICADO. Resumen del proyecto:" : "ERROR:", JSON.stringify(res.cuerpo));
  process.exit(res.ok ? 0 : 1);
}
const txt = JSON.stringify(res.cuerpo);
const m = /DRY_RUN (.*?)"\}?\s*$/.exec(txt) ?? /DRY_RUN ([^"]*(?:\\"[^"]*)*)/.exec(txt);
if (m) {
  console.log("DRY-RUN (todo revertido, nada quedó guardado):", m[1]!.replace(/\\"/g, '"'));
  process.exit(0);
}
console.error("Falló:", txt.slice(0, 600));
process.exit(1);
