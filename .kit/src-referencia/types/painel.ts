// SDR Kit · contrato da função painel-resumo (lida pela página Painel).
// Espelha supabase/functions/painel-resumo/index.ts. `normalizarResumo` preenche o que faltar
// com valores neutros: a tela nunca quebra quando a função devolve menos do que o esperado.

export interface LeadPrecisaDeHumano {
  id: string;
  nome: string | null;
  telefone: string;
  motivo: string | null;
  etapa: string | null;
  temperatura: string | null;
  resumo: string | null;
  ultima_mensagem_em: string | null;
}

export interface LeadsPorTemperatura {
  frio: number;
  morno: number;
  quente: number;
  total: number;
}

export interface PrimeiraResposta {
  /** Média em segundos entre a primeira mensagem do cliente e a primeira resposta do agente. */
  media_segundos: number | null;
  leads_medidos: number;
  /** Janela da medição, em dias. */
  dias: number;
}

export interface PedidosDoMes {
  /** false enquanto a etapa 5 (fechamento) não criou a tabela de pedidos. */
  disponivel: boolean;
  quantidade: number;
  total: number;
}

export interface ResumoPainel {
  ok: boolean;
  erro: string | null;
  gerado_em: string | null;
  leads_por_temperatura: LeadsPorTemperatura;
  novos_hoje: number;
  primeira_resposta: PrimeiraResposta;
  pedidos_mes: PedidosDoMes;
  precisa_de_humano: LeadPrecisaDeHumano[];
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
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

function textoOuNulo(valor: unknown): string | null {
  return typeof valor === "string" ? valor : null;
}

function objeto(valor: unknown): Record<string, unknown> {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};
}

export const RESUMO_VAZIO: ResumoPainel = {
  ok: true,
  erro: null,
  gerado_em: null,
  leads_por_temperatura: { frio: 0, morno: 0, quente: 0, total: 0 },
  novos_hoje: 0,
  primeira_resposta: { media_segundos: null, leads_medidos: 0, dias: 7 },
  pedidos_mes: { disponivel: false, quantidade: 0, total: 0 },
  precisa_de_humano: [],
};

/** Converte o corpo devolvido pela função no contrato da tela, sem confiar em nenhum campo. */
export function normalizarResumo(bruto: unknown): ResumoPainel {
  const r = objeto(bruto);
  const temp = objeto(r["leads_por_temperatura"]);
  const frio = numero(temp["frio"]);
  const morno = numero(temp["morno"]);
  const quente = numero(temp["quente"]);
  const resposta = objeto(r["primeira_resposta"]);
  const pedidos = objeto(r["pedidos_mes"]);
  const lista = Array.isArray(r["precisa_de_humano"]) ? r["precisa_de_humano"] : [];

  return {
    ok: r["ok"] !== false,
    erro: textoOuNulo(r["erro"]),
    gerado_em: textoOuNulo(r["gerado_em"]),
    leads_por_temperatura: {
      frio,
      morno,
      quente,
      total: numero(temp["total"], frio + morno + quente),
    },
    novos_hoje: numero(r["novos_hoje"]),
    primeira_resposta: {
      media_segundos: numeroOuNulo(resposta["media_segundos"]),
      leads_medidos: numero(resposta["leads_medidos"]),
      dias: numero(resposta["dias"], RESUMO_VAZIO.primeira_resposta.dias),
    },
    pedidos_mes: {
      disponivel: pedidos["disponivel"] === true,
      quantidade: numero(pedidos["quantidade"]),
      total: numero(pedidos["total"]),
    },
    precisa_de_humano: lista
      .map(objeto)
      .filter((l) => typeof l["id"] === "string" && l["id"] !== "")
      .map((l) => ({
        id: String(l["id"]),
        nome: textoOuNulo(l["nome"]),
        telefone: textoOuNulo(l["telefone"]) ?? "",
        motivo: textoOuNulo(l["motivo"]),
        etapa: textoOuNulo(l["etapa"]),
        temperatura: textoOuNulo(l["temperatura"]),
        resumo: textoOuNulo(l["resumo"]),
        ultima_mensagem_em: textoOuNulo(l["ultima_mensagem_em"]),
      })),
  };
}
