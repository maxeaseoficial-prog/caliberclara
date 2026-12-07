// SDR Kit · tipos da etapa 6: sequências de nutrição, passos e inscrições
import type { Lead } from "@/types/sdr";

export type Gatilho = "sem_resposta" | "objecao_preco" | "link_nao_pago";

export const GATILHOS: Record<Gatilho, { rotulo: string; descricao: string }> = {
  sem_resposta: { rotulo: "Cliente sumiu", descricao: "Conversou e parou de responder" },
  objecao_preco: { rotulo: "Achou caro", descricao: "Reclamou do preço e não fechou" },
  link_nao_pago: { rotulo: "Link sem pagamento", descricao: "Recebeu o link e não pagou" },
};

export function rotuloGatilho(gatilho: string | null | undefined): string {
  return (gatilho && GATILHOS[gatilho as Gatilho]?.rotulo) || gatilho || "";
}

export interface Sequencia {
  id: string;
  nome: string;
  gatilho: Gatilho;
  ativa: boolean;
  max_mensagens_por_dia: number;
  respeitar_horario: boolean;
  criado_em: string;
}

export interface SequenciaPasso {
  id: string;
  sequencia_id: string;
  ordem: number;
  atraso_horas: number;
  objetivo: string;
}

export interface SequenciaComPassos extends Sequencia {
  sequencia_passos: SequenciaPasso[];
}

/** Passo em edição na tela (ainda sem id quando é novo). */
export interface PassoRascunho {
  id?: string;
  ordem: number;
  atraso_horas: number;
  objetivo: string;
}

export type StatusInscricao = "ativa" | "concluida" | "cancelada";

export const MOTIVOS_ENCERRAMENTO: Record<string, string> = {
  respondeu: "Cliente respondeu",
  pagou: "Cliente pagou",
  "opt-out": "Pediu para não receber",
  manual: "Cancelada pelo vendedor",
  nao_contatar: "Lead marcado como não contatar",
  sem_passos: "Sequência sem passos",
  desativada: "Sequência desativada",
};

export function rotuloMotivo(motivo: string | null | undefined, status: StatusInscricao): string {
  if (status === "concluida") return "Todas as mensagens enviadas";
  if (!motivo) return "Cancelada";
  return MOTIVOS_ENCERRAMENTO[motivo] ?? motivo;
}

export interface Inscricao {
  id: string;
  lead_id: string;
  sequencia_id: string;
  passo_atual: number;
  proximo_envio_em: string | null;
  status: StatusInscricao;
  motivo_cancelamento: string | null;
  ultimo_envio_em: string | null;
  criado_em: string;
  atualizado_em: string;
}

export interface InscricaoCompleta extends Inscricao {
  lead: Pick<Lead, "nome" | "nome_whatsapp" | "telefone"> | null;
  sequencia: Pick<Sequencia, "nome" | "gatilho"> | null;
}

// ---------------------------------------------------------------------------
// Contrato da função regua-tick (botão "Enviar passo agora"): { ok, resultado: { acao, detalhe } }
// ---------------------------------------------------------------------------

export type AcaoRegua = "enviado" | "adiado" | "cancelado" | "concluido" | "erro" | "ignorado";

export interface ResultadoRegua {
  acao: AcaoRegua;
  detalhe?: string;
  inscricao_id?: string;
}

export interface RespostaReguaTick {
  ok?: boolean;
  erro?: string;
  resultado?: ResultadoRegua;
}

export const ROTULO_ACAO_REGUA: Record<AcaoRegua, string> = {
  enviado: "Passo enviado",
  adiado: "Envio adiado",
  cancelado: "Inscrição cancelada",
  concluido: "Sequência concluída",
  erro: "Erro no envio",
  ignorado: "Nada a fazer",
};
