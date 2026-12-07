// SDR Kit · tipos do catálogo (tabelas produtos e condicoes_pagamento) e da importação por CSV

export interface Produto {
  id: string;
  sku: string;
  nome: string;
  categoria: string | null;
  descricao: string | null;
  preco: number;
  preco_pix: number | null;
  estoque: number;
  prazo_envio_dias: number;
  peso_gramas: number | null;
  imagem_url: string | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
}

export type TipoCondicao = "pagamento" | "frete";

export interface CondicaoPagamento {
  id: string;
  tipo: TipoCondicao;
  nome: string;
  descricao: string | null;
  parcelas_max: number;
  juros_mensal_pct: number;
  desconto_pct: number;
  valor_minimo: number;
  valor: number;
  regioes: string | null;
  ativo: boolean;
  atualizado_em: string;
}

/** Estoque igual ou abaixo disto mostra o aviso "estoque baixo". */
export const ESTOQUE_BAIXO = 3;

// ---------------------------------------------------------------------------
// Importação por CSV
// ---------------------------------------------------------------------------

export type TipoCampo = "texto" | "numero" | "inteiro" | "booleano" | "opcao";

export interface CampoImportacao {
  /** Coluna da tabela. */
  chave: string;
  /** Como aparece para o lojista. */
  rotulo: string;
  tipo: TipoCampo;
  obrigatorio?: boolean;
  /** Cabeçalhos de CSV que casam com este campo (sem acento, minúsculo). */
  sinonimos: string[];
  /** Valores aceitos quando `tipo` é "opcao". */
  opcoes?: string[];
  /** Valor gravado quando a célula vem vazia (deve bater com o default do banco). */
  padrao?: string | number | boolean | null;
}

export interface ErroImportacao {
  /** Linha do arquivo (a 1 é o cabeçalho). */
  linha: number;
  campo: string;
  motivo: string;
}

export interface RelatorioImportacao {
  criados: number;
  atualizados: number;
  erros: ErroImportacao[];
  avisos: ErroImportacao[];
}

/** Mapeamento campo → cabeçalho do CSV. Cabeçalho vazio significa "ignorar". */
export type Mapeamento = Record<string, string>;
