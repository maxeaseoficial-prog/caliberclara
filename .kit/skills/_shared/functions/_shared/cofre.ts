// SDR Kit · leitura de chaves do cofre (Supabase Vault) via RPC restrita ao service_role
import type { Db } from "./db.ts";

const cache = new Map<string, { valor: string | null; em: number }>();
const TTL_MS = 60_000;

export async function chave(db: Db, provedor: string, campo = "chave"): Promise<string | null> {
  const k = provedor + ":" + campo;
  const c = cache.get(k);
  if (c && Date.now() - c.em < TTL_MS) return c.valor;
  const { data, error } = await db.rpc("get_integracao_chave", { p_provedor: provedor, p_campo: campo });
  if (error) { console.error("cofre", provedor, campo, error.message); return null; }
  const valor = (data as string | null) ?? null;
  cache.set(k, { valor, em: Date.now() });
  return valor;
}

export async function chaveObrigatoria(db: Db, provedor: string, campo = "chave"): Promise<string> {
  const v = await chave(db, provedor, campo);
  if (!v) throw new Error(`Integração ${provedor} (${campo}) não configurada. Cadastre em Configurações › Integrações.`);
  return v;
}
