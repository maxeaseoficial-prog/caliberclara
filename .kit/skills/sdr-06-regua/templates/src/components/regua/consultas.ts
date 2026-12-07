// SDR Kit · leituras compartilhadas pelas abas da Régua
import { banco } from "@/lib/banco";
import type { InscricaoCompleta, SequenciaComPassos } from "@/types/regua";

export const CHAVE_SEQUENCIAS = ["sequencias"] as const;
export const CHAVE_INSCRICOES_ATIVAS = ["inscricoes_regua", "ativas"] as const;
export const CHAVE_INSCRICOES_HISTORICO = ["inscricoes_regua", "historico"] as const;

const HISTORICO_LIMITE = 50;
const SELECAO_INSCRICAO =
  "*, lead:leads(nome, nome_whatsapp, telefone), sequencia:sequencias(nome, gatilho)";

export async function lerSequencias(): Promise<SequenciaComPassos[]> {
  const { data, error } = await banco
    .from("sequencias")
    .select("*, sequencia_passos(*)")
    .order("nome");
  if (error) throw error;
  return ((data ?? []) as SequenciaComPassos[]).map((s) => ({
    ...s,
    sequencia_passos: [...(s.sequencia_passos ?? [])].sort((a, b) => a.ordem - b.ordem),
  }));
}

export async function lerInscricoesAtivas(): Promise<InscricaoCompleta[]> {
  const { data, error } = await banco
    .from("inscricoes_regua")
    .select(SELECAO_INSCRICAO)
    .eq("status", "ativa")
    .order("proximo_envio_em", { ascending: true, nullsFirst: false });
  if (error) throw error;
  return (data ?? []) as InscricaoCompleta[];
}

export async function lerHistorico(): Promise<InscricaoCompleta[]> {
  const { data, error } = await banco
    .from("inscricoes_regua")
    .select(SELECAO_INSCRICAO)
    .in("status", ["concluida", "cancelada"])
    .order("atualizado_em", { ascending: false })
    .limit(HISTORICO_LIMITE);
  if (error) throw error;
  return (data ?? []) as InscricaoCompleta[];
}
