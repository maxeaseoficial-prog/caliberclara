// SDR Kit · cliente do modelo (Lovable AI gateway, OpenAI-compatível). Sem chave no Lovable Cloud.
import type { Db } from "./db.ts";
import { chave } from "./cofre.ts";

export interface FerramentaSchema { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } }
export type ConteudoParte = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export interface MensagemIA { role: "system" | "user" | "assistant" | "tool"; content: string | ConteudoParte[] | null; tool_calls?: ChamadaFerramenta[]; tool_call_id?: string; name?: string }
export interface ChamadaFerramenta { id: string; type: "function"; function: { name: string; arguments: string } }
export interface RespostaIA { conteudo: string | null; chamadas: ChamadaFerramenta[]; bruto: unknown; modelo: string }

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
const OPENAI = "https://api.openai.com/v1/chat/completions";

async function credenciais(db: Db, modelo: string): Promise<{ url: string; key: string; modelo: string }> {
  const lov = Deno.env.get("LOVABLE_API_KEY");
  if (lov) return { url: GATEWAY, key: lov, modelo };
  const oa = await chave(db, "openai", "chave");
  if (!oa) throw new Error("Nenhum modelo disponível: sem LOVABLE_API_KEY e sem chave OpenAI no cofre.");
  // fora do Lovable Cloud, mapeia o modelo do gateway para um da OpenAI
  const m = modelo.startsWith("openai/") ? modelo.slice(7) : modelo.includes("/") ? "gpt-4o-mini" : modelo;
  return { url: OPENAI, key: oa, modelo: m };
}

export interface OpcoesChat { modelo: string; mensagens: MensagemIA[]; ferramentas?: FerramentaSchema[]; escolhaFerramenta?: "auto" | "none"; json?: boolean; temperatura?: number; maxTokens?: number }

export async function chat(db: Db, o: OpcoesChat): Promise<RespostaIA> {
  const c = await credenciais(db, o.modelo);
  const corpo: Record<string, unknown> = { model: c.modelo, messages: o.mensagens, temperature: o.temperatura ?? 0.4 };
  if (o.maxTokens) corpo.max_tokens = o.maxTokens;
  if (o.ferramentas?.length && o.escolhaFerramenta !== "none") { corpo.tools = o.ferramentas; corpo.tool_choice = "auto"; }
  if (o.json) corpo.response_format = { type: "json_object" };
  const r = await fetch(c.url, { method: "POST", headers: { Authorization: "Bearer " + c.key, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  if (r.status === 429) throw new Error("Modelo ocupado (429). Tente de novo em instantes.");
  if (r.status === 402) throw new Error("Créditos de IA esgotados (402). Adicione créditos no Lovable.");
  if (!r.ok) throw new Error(`Modelo respondeu ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  const m = j.choices?.[0]?.message ?? {};
  return { conteudo: m.content ?? null, chamadas: m.tool_calls ?? [], bruto: j, modelo: c.modelo };
}

/** Saída estruturada: pede JSON e faz o parse com tolerância a cercas de código. */
export async function chatJson<T = Record<string, unknown>>(db: Db, o: Omit<OpcoesChat, "json">): Promise<T> {
  const r = await chat(db, { ...o, json: true, temperatura: o.temperatura ?? 0.1 });
  const txt = (r.conteudo ?? "").replace(/```json|```/g, "").trim();
  try { return JSON.parse(txt) as T; } catch { throw new Error("Modelo não devolveu JSON válido: " + txt.slice(0, 200)); }
}

/** Descreve uma imagem em uma linha (modelo multimodal do gateway). */
export async function descreverImagem(db: Db, modelo: string, base64: string, mime: string, legenda?: string): Promise<string> {
  const r = await chat(db, {
    modelo,
    temperatura: 0.2,
    maxTokens: 120,
    mensagens: [
      { role: "system", content: "Descreva a imagem em UMA linha, em português, para um vendedor que não a vê: o que aparece, texto visível, e se parece um produto (qual). Sem introdução." },
      { role: "user", content: [{ type: "text", text: legenda ? `Legenda do cliente: ${legenda}` : "Imagem recebida no WhatsApp." }, { type: "image_url", image_url: { url: `data:${mime};base64,${base64}` } }] },
    ],
  });
  return (r.conteudo ?? "").trim() || "imagem sem descrição";
}

/** Transcreve áudio com a OpenAI (o gateway do Lovable não transcreve). Chave vem do cofre. */
export async function transcreverAudio(db: Db, bytes: Uint8Array, mime: string): Promise<string> {
  const key = await chave(db, "openai", "chave");
  if (!key) throw new Error("Transcrição indisponível: cadastre a chave da OpenAI em Configurações › Integrações.");
  const ext = mime.includes("ogg") ? "ogg" : mime.includes("mp4") || mime.includes("m4a") ? "m4a" : mime.includes("mpeg") ? "mp3" : "ogg";
  const fd = new FormData();
  fd.append("file", new Blob([bytes as unknown as BlobPart], { type: mime }), `audio.${ext}`);
  fd.append("model", "gpt-4o-mini-transcribe");
  fd.append("language", "pt");
  const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: "Bearer " + key }, body: fd });
  if (!r.ok) throw new Error(`Transcrição falhou ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  return (j.text ?? "").trim();
}
