// SDR Kit · tipos da etapa 7: vendedores, gatilhos de transferência e transferências.
// Espelham a migration da etapa 7 (tabelas `vendedores`, `gatilhos_transferencia`,
// `transferencias`), a função SQL `transferencias_abertas()` e a função de backend
// `transferencia-acao`. Não dependem do types.ts gerado pelo Lovable: cada linha passa por
// um `normalizar*` antes de chegar à tela, então campo ausente vira valor neutro, nunca crash.
import type { Instancia, Objecao, Sentimento } from "@/types/sdr";

// ---------------------------------------------------------------------------
// Vendedores
// ---------------------------------------------------------------------------

export interface Vendedor {
  id: string;
  nome: string;
  /** E.164 sem "+", ex.: "5548999990000". */
  telefone: string;
  ativo: boolean;
  /** Recebe o briefing da conversa no WhatsApp quando uma transferência cai para ele. */
  recebe_briefing: boolean;
  ordem: number;
  criado_em: string;
  atualizado_em: string;
}

/** O que a tela grava ao criar ou editar (o banco preenche id, ordem e datas). */
export interface VendedorRascunho {
  nome: string;
  telefone: string;
  ativo: boolean;
  recebe_briefing: boolean;
}

/** Linha de `whatsapp_instancias` com o dono: `vendedor_id` null é a instância da loja. */
export interface InstanciaVendedor extends Instancia {
  vendedor_id: string | null;
}

// ---------------------------------------------------------------------------
// Gatilhos de transferência
// ---------------------------------------------------------------------------

export type TipoGatilho =
  | "pediu_humano"
  | "sentimento"
  | "quente_com_objecao"
  | "problema_pos_venda"
  | "valor_alto"
  | "erro_ferramenta"
  | "manual";

export const TIPOS_GATILHO: TipoGatilho[] = [
  "pediu_humano",
  "sentimento",
  "quente_com_objecao",
  "problema_pos_venda",
  "valor_alto",
  "erro_ferramenta",
  "manual",
];

export function tipoGatilhoValido(valor: unknown): TipoGatilho {
  return TIPOS_GATILHO.includes(valor as TipoGatilho) ? (valor as TipoGatilho) : "manual";
}

/**
 * Parâmetros de `gatilhos_transferencia.parametros` (jsonb), já normalizados.
 * Cada tipo usa só os seus campos (ver `CAMPOS_POR_TIPO`); os outros ficam neutros.
 */
export interface ParametrosGatilho {
  /** pediu_humano, problema_pos_venda: palavras ou frases que disparam. */
  palavras: string[];
  /** sentimento: quais sentimentos do lead disparam. */
  sentimentos: string[];
  /** quente_com_objecao: quais objeções, com o lead quente, disparam. */
  objecoes: string[];
  /** valor_alto: valor potencial (R$) a partir do qual dispara. */
  valor_minimo: number | null;
  /** erro_ferramenta: quantas falhas seguidas de ferramenta disparam. */
  falhas: number | null;
}

export type CampoParametro = keyof ParametrosGatilho;

export const CAMPOS_POR_TIPO: Record<TipoGatilho, CampoParametro[]> = {
  pediu_humano: ["palavras"],
  sentimento: ["sentimentos"],
  quente_com_objecao: ["objecoes"],
  problema_pos_venda: ["palavras"],
  valor_alto: ["valor_minimo"],
  erro_ferramenta: ["falhas"],
  manual: [],
};

export const PARAMETROS_VAZIOS: ParametrosGatilho = {
  palavras: [],
  sentimentos: [],
  objecoes: [],
  valor_minimo: null,
  falhas: null,
};

export interface Gatilho {
  id: string;
  nome: string;
  descricao: string | null;
  tipo: TipoGatilho;
  parametros: ParametrosGatilho;
  ativo: boolean;
  ordem: number;
}

export const ROTULO_TIPO_GATILHO: Record<TipoGatilho, string> = {
  pediu_humano: "Cliente pediu uma pessoa",
  sentimento: "Cliente irritado ou frustrado",
  quente_com_objecao: "Lead quente com objeção",
  problema_pos_venda: "Problema depois da venda",
  valor_alto: "Compra de valor alto",
  erro_ferramenta: "Atendente sem conseguir consultar",
  manual: "Transferência manual",
};

/** Como explicar o parâmetro para quem não é técnico. */
export const DICA_PARAMETRO: Record<CampoParametro, string> = {
  palavras: "Dispara quando a mensagem do cliente contém uma destas palavras ou frases.",
  sentimentos: "Dispara quando a Lia percebe um destes sentimentos na conversa.",
  objecoes: "Dispara quando um lead quente levanta uma destas objeções.",
  valor_minimo: "Dispara quando o valor potencial da compra chega a este valor (R$).",
  falhas: "Dispara depois deste número de falhas seguidas ao consultar preço, estoque ou frete.",
};

export const OPCOES_SENTIMENTO: Array<{ valor: Sentimento; rotulo: string }> = [
  { valor: "positivo", rotulo: "Animado" },
  { valor: "neutro", rotulo: "Neutro" },
  { valor: "negativo", rotulo: "Insatisfeito" },
  { valor: "frustrado", rotulo: "Frustrado" },
];

export const OPCOES_OBJECAO: Array<{ valor: Exclude<Objecao, "nenhuma">; rotulo: string }> = [
  { valor: "preco", rotulo: "Preço" },
  { valor: "prazo", rotulo: "Prazo" },
  { valor: "confianca", rotulo: "Confiança" },
  { valor: "indecisao", rotulo: "Indecisão" },
];

export function rotuloSentimento(valor: string): string {
  return OPCOES_SENTIMENTO.find((o) => o.valor === valor)?.rotulo ?? valor;
}

export function rotuloObjecao(valor: string): string {
  return OPCOES_OBJECAO.find((o) => o.valor === valor)?.rotulo ?? valor;
}

// ---------------------------------------------------------------------------
// Transferências
// ---------------------------------------------------------------------------

export type StatusTransferencia = "aberta" | "assumida" | "devolvida" | "encerrada";

export const STATUS_TRANSFERENCIA: StatusTransferencia[] = [
  "aberta",
  "assumida",
  "devolvida",
  "encerrada",
];

export function statusTransferenciaValido(valor: unknown): StatusTransferencia {
  return STATUS_TRANSFERENCIA.includes(valor as StatusTransferencia)
    ? (valor as StatusTransferencia)
    : "aberta";
}

export const ROTULO_STATUS_TRANSFERENCIA: Record<StatusTransferencia, string> = {
  aberta: "Aguardando vendedor",
  assumida: "Com o vendedor",
  devolvida: "Devolvida para a Lia",
  encerrada: "Encerrada",
};

/** Só estas duas contam como "em andamento" na tela. */
export const STATUS_EM_ANDAMENTO: StatusTransferencia[] = ["aberta", "assumida"];

export interface Transferencia {
  id: string;
  lead_id: string;
  vendedor_id: string | null;
  gatilho_id: string | null;
  motivo: string | null;
  /** Texto pronto para o WhatsApp do vendedor (quebras de linha preservadas). */
  briefing: string | null;
  status: StatusTransferencia;
  aviso_cliente_enviado_em: string | null;
  briefing_enviado_em: string | null;
  criado_em: string;
  assumida_em: string | null;
  encerrada_em: string | null;
}

/**
 * Linha de `rpc('transferencias_abertas')` e item de `painel-resumo.transferencias_abertas`.
 * Os dois chegam ao mesmo formato: `briefing_resumo` vem da função ou é tirado do `briefing`.
 */
export interface TransferenciaAberta extends Transferencia {
  lead_nome: string | null;
  telefone: string;
  vendedor_nome: string | null;
  gatilho_nome: string | null;
  briefing_resumo: string | null;
}

// ---------------------------------------------------------------------------
// Contrato da função `transferencia-acao` (POST, usuário logado)
// ---------------------------------------------------------------------------

export type AcaoTransferencia = "transferir" | "assumir" | "devolver" | "encerrar" | "reatribuir";

export type CorpoTransferencia =
  | { acao: "transferir"; lead_id: string; vendedor_id?: string; motivo: string }
  | { acao: "assumir" | "devolver" | "encerrar"; transferencia_id: string }
  | { acao: "reatribuir"; transferencia_id: string; vendedor_id: string };

export interface RespostaTransferencia {
  ok?: boolean;
  erro?: string;
  transferencia?: Transferencia | null;
}

// ---------------------------------------------------------------------------
// Normalização (nunca confiar em campo vindo do banco ou da função)
// ---------------------------------------------------------------------------

function objeto(valor: unknown): Record<string, unknown> {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};
}

function texto(valor: unknown, padrao = ""): string {
  return typeof valor === "string" ? valor : padrao;
}

function textoOuNulo(valor: unknown): string | null {
  return typeof valor === "string" && valor !== "" ? valor : null;
}

function numero(valor: unknown, padrao = 0): number {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : padrao;
  if (typeof valor === "string" && valor.trim() !== "") {
    const n = Number(valor);
    return Number.isFinite(n) ? n : padrao;
  }
  return padrao;
}

function numeroOuNulo(valor: unknown): number | null {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  if (typeof valor === "string" && valor.trim() !== "") {
    const n = Number(valor);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function booleano(valor: unknown, padrao: boolean): boolean {
  return typeof valor === "boolean" ? valor : padrao;
}

function listaDeTextos(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((v): v is string => typeof v === "string" && v.trim() !== "");
}

const TAMANHO_RESUMO = 140;

/** Primeira linha útil do briefing, cortada, para listas. */
export function resumoDoBriefing(briefing: string | null | undefined): string | null {
  if (!briefing) return null;
  const linha =
    briefing
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l !== "") ?? "";
  if (!linha) return null;
  return linha.length > TAMANHO_RESUMO ? `${linha.slice(0, TAMANHO_RESUMO - 1)}…` : linha;
}

export function normalizarVendedor(bruto: unknown): Vendedor {
  const v = objeto(bruto);
  return {
    id: texto(v["id"]),
    nome: texto(v["nome"]),
    telefone: texto(v["telefone"]),
    ativo: booleano(v["ativo"], true),
    recebe_briefing: booleano(v["recebe_briefing"], true),
    ordem: numero(v["ordem"]),
    criado_em: texto(v["criado_em"]),
    atualizado_em: texto(v["atualizado_em"]),
  };
}

export function normalizarParametros(bruto: unknown): ParametrosGatilho {
  const p = objeto(bruto);
  return {
    palavras: listaDeTextos(p["palavras"]),
    sentimentos: listaDeTextos(p["sentimentos"]),
    objecoes: listaDeTextos(p["objecoes"]),
    valor_minimo: numeroOuNulo(p["valor_minimo"]),
    falhas: numeroOuNulo(p["falhas"]),
  };
}

/** Só os campos que o tipo usa, no formato que o banco espera em `parametros`. */
export function parametrosParaSalvar(
  tipo: TipoGatilho,
  parametros: ParametrosGatilho,
): Record<string, unknown> {
  const saida: Record<string, unknown> = {};
  for (const campo of CAMPOS_POR_TIPO[tipo]) {
    const valor = parametros[campo];
    if (valor !== null) saida[campo] = valor;
  }
  return saida;
}

export function normalizarGatilho(bruto: unknown): Gatilho {
  const g = objeto(bruto);
  return {
    id: texto(g["id"]),
    nome: texto(g["nome"]),
    descricao: textoOuNulo(g["descricao"]),
    tipo: tipoGatilhoValido(g["tipo"]),
    parametros: normalizarParametros(g["parametros"]),
    ativo: booleano(g["ativo"], true),
    ordem: numero(g["ordem"]),
  };
}

export function normalizarTransferencia(bruto: unknown): Transferencia {
  const t = objeto(bruto);
  return {
    id: texto(t["id"]),
    lead_id: texto(t["lead_id"]),
    vendedor_id: textoOuNulo(t["vendedor_id"]),
    gatilho_id: textoOuNulo(t["gatilho_id"]),
    motivo: textoOuNulo(t["motivo"]),
    briefing: textoOuNulo(t["briefing"]),
    status: statusTransferenciaValido(t["status"]),
    aviso_cliente_enviado_em: textoOuNulo(t["aviso_cliente_enviado_em"]),
    briefing_enviado_em: textoOuNulo(t["briefing_enviado_em"]),
    criado_em: texto(t["criado_em"]),
    assumida_em: textoOuNulo(t["assumida_em"]),
    encerrada_em: textoOuNulo(t["encerrada_em"]),
  };
}

export function normalizarTransferenciaAberta(bruto: unknown): TransferenciaAberta {
  const t = objeto(bruto);
  const base = normalizarTransferencia(bruto);
  return {
    ...base,
    lead_nome: textoOuNulo(t["lead_nome"]),
    telefone: texto(t["telefone"]),
    vendedor_nome: textoOuNulo(t["vendedor_nome"]),
    gatilho_nome: textoOuNulo(t["gatilho_nome"]),
    briefing_resumo: textoOuNulo(t["briefing_resumo"]) ?? resumoDoBriefing(base.briefing),
  };
}

/** Lista vinda de rpc ou de função: descarta o que não tem id. */
export function normalizarTransferenciasAbertas(bruto: unknown): TransferenciaAberta[] {
  const lista = Array.isArray(bruto) ? bruto : [];
  return lista.map(normalizarTransferenciaAberta).filter((t) => t.id !== "");
}
