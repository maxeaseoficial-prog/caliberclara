// SDR Kit · utilidades de plataforma usadas por todas as telas.
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente sem os tipos gerados pelo Lovable. O kit define os seus próprios tipos
 * em `types/sdr.ts`, então as telas não quebram quando o `types.ts` ainda não foi
 * regenerado depois de uma migration. É o único cast do kit: `lib/banco.ts`
 * reexporta este mesmo objeto como `banco`. Auth, realtime e functions são os mesmos.
 */
export const db = supabase as unknown as SupabaseClient;

/** Endereço do Supabase: no navegador vem do Vite; no servidor (SSR) cai no process.env. */
function urlDoSupabase(): string {
  const doVite = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
  if (doVite) return doVite;
  return typeof process !== "undefined" ? (process.env["SUPABASE_URL"] ?? "") : "";
}

/** Endereço base das funções deste projeto. */
export const URL_FUNCOES = `${urlDoSupabase()}/functions/v1`;

const CHAVE_SESSAO = "sdr:ambiente_registrado";

/**
 * Grava o endereço das funções na tabela `ambiente` (rpc `registrar_ambiente`).
 * Roda uma vez por sessão do navegador; cron e gatilhos leem esse endereço.
 */
export async function registrarAmbiente(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if (window.sessionStorage.getItem(CHAVE_SESSAO) === URL_FUNCOES) return;
    const { error } = await db.rpc("registrar_ambiente", { p_url_funcoes: URL_FUNCOES });
    if (error) {
      console.warn("registrar_ambiente:", error.message);
      return;
    }
    window.sessionStorage.setItem(CHAVE_SESSAO, URL_FUNCOES);
  } catch (e) {
    console.warn("registrar_ambiente:", e);
  }
}

/** "5548999990000" → "+55 (48) 99999-0000". Outros países: "+<dígitos>". */
export function formatarTelefone(e164: string | null | undefined): string {
  const digitos = (e164 ?? "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.startsWith("55") && (digitos.length === 12 || digitos.length === 13)) {
    const ddd = digitos.slice(2, 4);
    const resto = digitos.slice(4);
    return `+55 (${ddd}) ${resto.slice(0, resto.length - 4)}-${resto.slice(-4)}`;
  }
  return `+${digitos}`;
}

/** "Marina Souza" → "MS". Sem nome → "?". */
export function iniciais(nome: string | null | undefined): string {
  const partes = (nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0]?.charAt(0) ?? "";
  const ultima = partes.length > 1 ? (partes[partes.length - 1]?.charAt(0) ?? "") : "";
  return (primeira + ultima).toUpperCase();
}

/** Nome para mostrar: nome > nome do WhatsApp > telefone formatado. */
export function nomeDoLead(lead: {
  nome: string | null;
  nome_whatsapp: string | null;
  telefone: string;
}): string {
  return lead.nome?.trim() || lead.nome_whatsapp?.trim() || formatarTelefone(lead.telefone);
}

/**
 * O canal grava mídia como "[áudio] transcrição", "[imagem] legenda", etc.
 * Devolve só o texto depois do marcador.
 */
export function textoSemMarcador(conteudo: string | null | undefined): string {
  return (conteudo ?? "").replace(/^\[[^\]]*\]\s*/, "").trim();
}

const fmtHora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const fmtDiaMes = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const fmtDiaCompleto = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "2-digit",
  month: "long",
});

export function formatarHora(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : fmtHora.format(d);
}

/** Para listas: hoje → "14:32"; ontem → "Ontem"; antes → "07/09". */
export function formatarQuando(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hoje = new Date();
  const mesmoDia = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (mesmoDia(d, hoje)) return fmtHora.format(d);
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);
  if (mesmoDia(d, ontem)) return "Ontem";
  return fmtDiaMes.format(d);
}

/** Separador de dia dentro da conversa: "Hoje", "Ontem" ou "segunda-feira, 07 de setembro". */
export function rotuloDoDia(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hoje = new Date();
  const chave = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  if (chave(d) === chave(hoje)) return "Hoje";
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);
  if (chave(d) === chave(ontem)) return "Ontem";
  return fmtDiaCompleto.format(d);
}

/** Chave de dia (para agrupar mensagens por data). */
export function chaveDoDia(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Extrai uma mensagem legível de um erro de `functions.invoke`.
 * Quando a função responde com status de erro, o corpo vem em `error.context`.
 */
export async function lerErroFuncao(error: unknown, data?: unknown): Promise<string> {
  const corpo = data as { erro?: string; error?: string } | null | undefined;
  if (corpo?.erro) return corpo.erro;
  if (corpo?.error) return corpo.error;
  const ctx = (error as { context?: unknown } | null)?.context;
  if (ctx instanceof Response) {
    try {
      const j = (await ctx.clone().json()) as { erro?: string; error?: string; message?: string };
      const m = j.erro ?? j.error ?? j.message;
      if (m) return m;
    } catch {
      // corpo não é JSON
    }
  }
  const msg = (error as { message?: string } | null)?.message;
  return msg || "Não foi possível concluir. Tente de novo.";
}

/** Copia texto para a área de transferência com fallback para navegadores antigos. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (typeof navigator === "undefined") return false;
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}
