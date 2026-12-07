// SDR Kit · helpers HTTP para funções de backend
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-token-interno, asaas-access-token",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

export function preflight(req: Request): Response | null {
  return req.method === "OPTIONS" ? new Response("ok", { headers: corsHeaders }) : null;
}

export async function lerJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { return {} as T; }
}

/** `GET ?ping=1` → prova de versão publicada (contrato de etapa). Devolve null se não for ping. */
export function ping(req: Request, funcao: string, versao: string): Response | null {
  if (req.method !== "GET") return null;
  const u = new URL(req.url);
  return u.searchParams.get("ping") ? json({ funcao, versao }) : null;
}

// O runtime das Edge Functions expõe EdgeRuntime.waitUntil para trabalho depois da resposta.
declare const EdgeRuntime: { waitUntil?: (p: Promise<unknown>) => void } | undefined;

/**
 * Executa `trabalho` depois de responder (webhook responde 200 rápido). Se o runtime não
 * oferecer waitUntil, roda de forma síncrona antes de devolver, sem perder nada.
 */
export async function emSegundoPlano(trabalho: () => Promise<unknown>, rotulo = "segundo plano"): Promise<void> {
  const p = () => trabalho().catch((e) => console.error(`[${rotulo}]`, e instanceof Error ? e.message : String(e)));
  try {
    if (typeof EdgeRuntime !== "undefined" && typeof EdgeRuntime?.waitUntil === "function") { EdgeRuntime.waitUntil(p()); return; }
  } catch { /* runtime sem waitUntil: segue síncrono */ }
  await p();
}

export function mensagemDeErro(e: unknown): string {
  return e instanceof Error ? e.message : typeof e === "string" ? e : JSON.stringify(e);
}
