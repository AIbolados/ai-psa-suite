import "server-only";

// Cascada de proveedores LLM compatibles con la API de chat de OpenAI (todos con capa gratuita).
// Una clave ausente salta al siguiente proveedor; un fallo lo deja en pausa unos segundos.
// Las claves se leen solo del entorno (secretos del Worker) y nunca se registran.

export type LlmRespuesta = {
  contenido: string;
  proveedor: string;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
  latenciaMs: number;
};

export type LlmOpciones = { sistema: string; usuario: string; temperatura?: number; json?: boolean; maxTokens?: number };

type Proveedor = {
  id: string;
  url: string;
  claveEnv: string;
  modeloEnv: string;
  modelosDefecto: string[];
};

const PROVEEDORES: Proveedor[] = [
  {
    id: "nim",
    url: "https://integrate.api.nvidia.com/v1/chat/completions",
    claveEnv: "NIM_API_KEY",
    modeloEnv: "NIM_MODEL",
    modelosDefecto: ["meta/llama-3.3-70b-instruct", "meta/llama-3.1-70b-instruct"],
  },
  {
    id: "openrouter",
    url: "https://openrouter.ai/api/v1/chat/completions",
    claveEnv: "OPENROUTER_API_KEY",
    modeloEnv: "OPENROUTER_MODEL",
    modelosDefecto: ["meta-llama/llama-3.3-70b-instruct:free", "meta-llama/llama-3.1-8b-instruct:free"],
  },
  {
    id: "cerebras",
    url: "https://api.cerebras.ai/v1/chat/completions",
    claveEnv: "CEREBRAS_API_KEY",
    modeloEnv: "CEREBRAS_MODEL",
    modelosDefecto: ["llama-3.3-70b", "llama3.1-8b"],
  },
  {
    id: "nara",
    url: "https://api.nara.ai/v1/chat/completions",
    claveEnv: "NARA_API_KEY",
    modeloEnv: "NARA_MODEL",
    modelosDefecto: ["gpt-4o-mini"],
  },
  {
    id: "mistral",
    url: "https://api.mistral.ai/v1/chat/completions",
    claveEnv: "MISTRAL_API_KEY",
    modeloEnv: "MISTRAL_MODEL",
    modelosDefecto: ["mistral-small-latest", "open-mistral-nemo"],
  },
  {
    id: "huggingface",
    url: "https://router.huggingface.co/v1/chat/completions",
    claveEnv: "HUGGINGFACE_API_KEY",
    modeloEnv: "HUGGINGFACE_MODEL",
    modelosDefecto: ["Qwen/Qwen2.5-72B-Instruct", "meta-llama/Llama-3.1-8B-Instruct"],
  },
  {
    id: "groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    claveEnv: "GROQ_API_KEY",
    modeloEnv: "GROQ_MODEL",
    modelosDefecto: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  },
  {
    id: "gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    claveEnv: "GEMINI_API_KEY",
    modeloEnv: "GEMINI_MODEL",
    modelosDefecto: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"],
  },
];

const ORDEN_DEFECTO = "nim,openrouter,cerebras,nara,mistral,huggingface,groq,gemini";
const PAUSA_MS = 60_000;
const TIMEOUT_MS = 20_000;
const enPausa = new Map<string, number>();

export type IntentoLlm = { proveedor: string; modelo: string; ok: boolean; latenciaMs: number; tokensEntrada: number; tokensSalida: number };

/** Resuelve la lista ordenada y sin duplicados de modelos a probar para un proveedor. */
export function modelosDeProveedor(p: Proveedor): string[] {
  const custom = (process.env[p.modeloEnv] || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([...custom, ...p.modelosDefecto])];
}

/** Hay al menos un proveedor con clave configurada (evita trabajo inútil). */
export function hayLlmConfigurado(): boolean {
  return PROVEEDORES.some((p) => Boolean(process.env[p.claveEnv]));
}

async function llamar(p: Proveedor, modelo: string, o: LlmOpciones): Promise<LlmRespuesta> {
  const clave = process.env[p.claveEnv] as string;
  const t0 = Date.now();
  const res = await fetch(p.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${clave}` },
    body: JSON.stringify({
      model: modelo,
      messages: [
        { role: "system", content: o.sistema },
        { role: "user", content: o.usuario },
      ],
      temperature: o.temperatura ?? 0.1,
      max_tokens: o.maxTokens ?? 700,
      ...(o.json ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const contenido = data.choices?.[0]?.message?.content?.trim();
  if (!contenido) throw new Error("respuesta vacía");
  return {
    contenido,
    proveedor: p.id,
    modelo,
    tokensEntrada: data.usage?.prompt_tokens ?? 0,
    tokensSalida: data.usage?.completion_tokens ?? 0,
    latenciaMs: Date.now() - t0,
  };
}

/**
 * Prueba los proveedores y sus modelos de respaldo en orden. Devuelve la primera respuesta válida junto con
 * el registro de intentos (para la analítica de consumo). Lanza error si ninguno responde.
 */
export async function llamarLlm(o: LlmOpciones): Promise<{ respuesta: LlmRespuesta; intentos: IntentoLlm[] }> {
  const orden = (process.env.LLM_PROVIDER_ORDER || ORDEN_DEFECTO).split(",").map((s) => s.trim().toLowerCase());
  const intentos: IntentoLlm[] = [];

  for (const id of orden) {
    const p = PROVEEDORES.find((x) => x.id === id);
    if (!p || !process.env[p.claveEnv]) continue;
    const pausaProv = enPausa.get(id);
    if (pausaProv && Date.now() < pausaProv) continue;

    for (const modelo of modelosDeProveedor(p)) {
      const clavePausa = `${id}:${modelo}`;
      const hasta = enPausa.get(clavePausa);
      if (hasta && Date.now() < hasta) continue;

      const t0 = Date.now();
      try {
        const respuesta = await llamar(p, modelo, o);
        intentos.push({
          proveedor: id,
          modelo: respuesta.modelo,
          ok: true,
          latenciaMs: respuesta.latenciaMs,
          tokensEntrada: respuesta.tokensEntrada,
          tokensSalida: respuesta.tokensSalida,
        });
        return { respuesta, intentos };
      } catch (e) {
        const status = (e as { status?: number })?.status;
        enPausa.set(clavePausa, Date.now() + PAUSA_MS);
        intentos.push({ proveedor: id, modelo, ok: false, latenciaMs: Date.now() - t0, tokensEntrada: 0, tokensSalida: 0 });
        console.warn(`[leads/llm] ${id}/${modelo} falló: ${e instanceof Error ? e.message : "error"}`);
        if (status === 401 || status === 403) {
          enPausa.set(id, Date.now() + PAUSA_MS);
          break;
        }
      }
    }
  }
  throw new LlmNoDisponible(intentos);
}

export class LlmNoDisponible extends Error {
  constructor(readonly intentos: IntentoLlm[]) {
    super("Ningún proveedor de IA respondió o hay claves configuradas.");
  }
}
