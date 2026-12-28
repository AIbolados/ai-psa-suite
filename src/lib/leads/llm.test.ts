import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { hayLlmConfigurado, llamarLlm, modelosDeProveedor } from "./llm";

describe("llm cascade", () => {
  const envBackup = { ...process.env };

  afterEach(() => {
    process.env = { ...envBackup };
    vi.unstubAllGlobals();
  });

  it("resuelve modelos personalizados sin duplicados antes de los de respaldo", () => {
    process.env.GEMINI_MODEL = "gemini-custom-1, gemini-2.5-flash";
    const list = modelosDeProveedor({
      id: "gemini",
      url: "https://example.invalid",
      claveEnv: "GEMINI_API_KEY",
      modeloEnv: "GEMINI_MODEL",
      modelosDefecto: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"],
    });
    expect(list).toEqual([
      "gemini-custom-1",
      "gemini-2.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
      "gemini-2.5-flash-lite",
    ]);
  });

  it("rota entre los 4 modelos de Gemini cuando los primeros fallan", async () => {
    process.env.LLM_PROVIDER_ORDER = "gemini";
    process.env.GEMINI_API_KEY = "test-key";
    expect(hayLlmConfigurado()).toBe(true);

    const llamados: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { model: string };
        llamados.push(body.model);
        if (llamados.length < 3) {
          return new Response("rate limit", { status: 429 });
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"ok":true}' } }],
            usage: { prompt_tokens: 10, completion_tokens: 5 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    const { respuesta, intentos } = await llamarLlm({ sistema: "sys", usuario: "usr", json: true });
    expect(llamados).toEqual(["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-2.5-flash"]);
    expect(respuesta.modelo).toBe("gemini-2.5-flash");
    expect(intentos.map((i) => [i.modelo, i.ok])).toEqual([
      ["gemini-3.5-flash-lite", false],
      ["gemini-3.8-flash", false],
      ["gemini-2.5-flash", true],
    ]);
  });
});
