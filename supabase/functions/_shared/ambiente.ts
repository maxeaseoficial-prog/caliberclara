// SDR Kit · autenticação de chamadas internas (cron, gatilhos, função→função) e do usuário do app
import type { Db } from "./db.ts";

export async function tokenInterno(db: Db): Promise<string> {
  const { data, error } = await db.from("ambiente").select("token_interno").eq("id", 1).single();
  if (error || !data) throw new Error("ambiente nao registrado");
  return data.token_interno as string;
}

/** Aceita: header x-token-interno igual ao da tabela ambiente, ou Bearer com a service role key. */
export async function exigirInterno(req: Request, db: Db): Promise<boolean> {
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (bearer && bearer === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return true;
  const t = req.headers.get("x-token-interno");
  if (!t) return false;
  return t === (await tokenInterno(db));
}

export interface UsuarioApp { id: string; email: string | null }

/** Usuário do app autenticado (JWT do Supabase Auth no header Authorization). Null se não houver. */
export async function usuarioAutenticado(req: Request, db: Db): Promise<UsuarioApp | null> {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt || jwt === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return null;
  try {
    const { data, error } = await db.auth.getUser(jwt);
    if (error || !data?.user) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  } catch { return null; }
}

/** Interno OU usuário do app. Para funções que o front chama e o backend também (ex.: whatsapp-envio). */
export async function exigirInternoOuUsuario(req: Request, db: Db): Promise<boolean> {
  if (await exigirInterno(req, db)) return true;
  return (await usuarioAutenticado(req, db)) !== null;
}

/** Chama outra função do mesmo projeto com o token interno. Não espera resposta se `esperar` for false. */
export async function chamarFuncao(db: Db, nome: string, corpo: Record<string, unknown>, esperar = true): Promise<Response | null> {
  const url = Deno.env.get("SUPABASE_URL")! + "/functions/v1/" + nome;
  const p = fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-token-interno": await tokenInterno(db) },
    body: JSON.stringify(corpo),
  });
  if (!esperar) { p.catch((e) => console.error("chamarFuncao", nome, e)); return null; }
  return await p;
}
