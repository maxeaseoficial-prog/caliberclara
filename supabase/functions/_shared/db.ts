// SDR Kit · cliente de serviço e utilidades de banco
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export type Db = SupabaseClient;

export function dbServico(): Db {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY ausentes no ambiente da função");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface Configuracoes {
  id: number; nome_loja: string; persona_agente: string | null; horario_inicio: string; horario_fim: string; fuso: string;
  tempo_agrupamento_segundos: number; horas_sem_resposta_para_regua: number; agente_ativo: boolean; modo_teste: boolean;
  telefone_teste: string | null; modelo_ia: string; canal_ativo: "evolution" | "zernio";
  url_app?: string | null; // endereço do app, gravado no login (migration 0008_equipe)
}

export async function configuracoes(db: Db): Promise<Configuracoes> {
  const { data, error } = await db.from("configuracoes").select("*").eq("id", 1).single();
  if (error || !data) throw new Error("configuracoes ausentes: " + (error?.message ?? "sem linha"));
  return data as Configuracoes;
}

export interface Lead {
  id: string; nome: string | null; nome_whatsapp: string | null; telefone: string; avatar_url: string | null; avatar_atualizado_em: string | null; origem: string; cidade: string | null;
  etapa: string; temperatura: string; score: number; sentimento: string | null; objecao: string | null; resumo_ia: string | null;
  proxima_acao: string | null; produto_interesse: string | null; valor_potencial: number | null; atendimento_humano: boolean;
  nao_contatar: boolean; ultima_mensagem_em: string | null; ultima_resposta_agente_em: string | null;
  zernio_conversation_id?: string | null; // canal Zernio (migration 0003_zernio)
  vendedor_id?: string | null; // dono do lead quando transferido a um vendedor (migration 0008_equipe)
}

export async function registrarEvento(db: Db, lead_id: string | null, tipo: string, descricao: string, dados: Record<string, unknown> = {}): Promise<void> {
  const { error } = await db.from("lead_eventos").insert({ lead_id, tipo, descricao, dados });
  if (error) console.error("registrarEvento falhou", error.message);
}

export async function leadPorId(db: Db, id: string): Promise<Lead> {
  const { data, error } = await db.from("leads").select("*").eq("id", id).single();
  if (error || !data) throw new Error("lead nao encontrado: " + id);
  return data as Lead;
}

/** Encontra ou cria o lead pelo telefone (E.164 só dígitos). */
export async function leadPorTelefone(db: Db, telefone: string, extras: Partial<Lead> = {}): Promise<{ lead: Lead; novo: boolean }> {
  const { data } = await db.from("leads").select("*").eq("telefone", telefone).maybeSingle();
  if (data) return { lead: data as Lead, novo: false };
  const { data: criado, error } = await db.from("leads").insert({ telefone, origem: "whatsapp", ...extras }).select("*").single();
  if (error || !criado) throw new Error("falha ao criar lead: " + error?.message);
  await registrarEvento(db, criado.id, "lead_criado", "Lead criado a partir do WhatsApp", { telefone });
  return { lead: criado as Lead, novo: true };
}

/** Horário comercial da loja no fuso configurado. */
export function dentroDoHorario(cfg: Configuracoes, agora = new Date()): boolean {
  const hhmm = new Intl.DateTimeFormat("pt-BR", { timeZone: cfg.fuso, hour: "2-digit", minute: "2-digit", hour12: false }).format(agora);
  return hhmm >= cfg.horario_inicio.slice(0, 5) && hhmm <= cfg.horario_fim.slice(0, 5);
}

export function agoraSaoPaulo(fuso = "America/Sao_Paulo"): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, dateStyle: "full", timeStyle: "short" }).format(new Date());
}
