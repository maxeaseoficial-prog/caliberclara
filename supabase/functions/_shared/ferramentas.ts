// SDR Kit · catálogo de ferramentas do agente: o que a IA pode consultar e fazer na loja.
// Cada ferramenta declara capacidade (consulta|lead|fechamento|humano) e efeito (le|escreve|envia).
// Fechamento só entra quando a tabela pedidos existe (etapa 5); transferir_para_humano entra sempre.
import type { Configuracoes, Db, Lead } from "./db.ts";
import { registrarEvento } from "./db.ts";
import type { FerramentaSchema } from "./ia.ts";
import { truncar } from "./texto.ts";
import { ferramentasFechamento } from "./ferramentas-fechamento.ts";
import { transferir } from "./transferencia.ts";

export type Capacidade = "consulta" | "lead" | "fechamento" | "humano";
export type Efeito = "le" | "escreve" | "envia";

export interface ContextoFerramenta { db: Db; lead: Lead; cfg: Configuracoes; simulador: boolean }

export interface Ferramenta {
  nome: string;
  /** Escrita para o modelo decidir QUANDO usar, não só o que faz. */
  descricao: string;
  capacidade: Capacidade;
  efeito: Efeito;
  /** JSON Schema dos argumentos. */
  parametros: Record<string, unknown>;
  executar: (args: Record<string, unknown>, ctx: ContextoFerramenta) => Promise<unknown>;
}

export interface ResultadoFerramenta { ok: boolean; resultado?: unknown; erro?: string }

/* ── helpers de schema e de argumento (reutilizados por ferramentas-fechamento.ts) ── */
export const obj = (props: Record<string, unknown>, obrigatorios: string[] = []): Record<string, unknown> =>
  obrigatorios.length ? { type: "object", properties: props, required: obrigatorios } : { type: "object", properties: props };
export const texto = (description: string) => ({ type: "string", description });
export const numero = (description: string) => ({ type: "number", description });
export const inteiro = (description: string) => ({ type: "integer", description });

/** Lê um argumento de texto; lança erro legível (o modelo lê e corrige) quando falta. */
export function argTexto(args: Record<string, unknown>, nome: string, obrigatorio = true): string {
  const v = args?.[nome];
  const s = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  if (!s && obrigatorio) throw new Error(`argumento "${nome}" é obrigatório`);
  return s;
}

export function argNumero(args: Record<string, unknown>, nome: string, obrigatorio = true): number | null {
  const v = args?.[nome];
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
  if (!Number.isFinite(n)) {
    if (obrigatorio) throw new Error(`argumento "${nome}" precisa ser um número`);
    return null;
  }
  return n;
}

/** "R$ 1.234,56" (espaço comum, não o duro que o Intl devolve). */
export function reais(v: number | string | null | undefined): string {
  const n = Number(v ?? 0);
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isFinite(n) ? n : 0).replace(/ /g, " ");
}

/* ── a tabela pedidos existe? (etapa 5 aplicada) ──
   Positivo é permanente no isolate; negativo vale 5 min, para o agente enxergar a etapa 5
   sem redeploy. Só erro de "tabela não existe" é cacheado; erro transitório não vira "ausente". */
let cachePedidos: { existe: boolean; em: number } | null = null;
const TTL_NEGATIVO_MS = 5 * 60_000;

export async function temTabelaPedidos(db: Db): Promise<boolean> {
  if (cachePedidos && (cachePedidos.existe || Date.now() - cachePedidos.em < TTL_NEGATIVO_MS)) return cachePedidos.existe;
  const { error } = await db.from("pedidos").select("id").limit(1);
  if (!error) { cachePedidos = { existe: true, em: Date.now() }; return true; }
  const ausente = error.code === "42P01" || error.code === "PGRST205" || /does not exist|could not find the table/i.test(error.message ?? "");
  if (ausente) cachePedidos = { existe: false, em: Date.now() };
  else console.error("temTabelaPedidos: erro inesperado, tratando como ausente sem cachear", error.message);
  return false;
}

/* ── produtos ── */
interface Produto { sku: string; nome: string; categoria: string | null; preco: number; preco_pix: number | null; estoque: number; prazo_envio_dias: number; ativo: boolean }

function resumirProduto(p: Produto) {
  const estoque = Number(p.estoque ?? 0);
  return {
    nome: p.nome,
    sku: p.sku,
    categoria: p.categoria ?? undefined,
    preco: reais(p.preco),
    preco_pix: p.preco_pix != null ? reais(p.preco_pix) : reais(p.preco),
    estoque,
    disponibilidade: estoque <= 0 ? "sem estoque" : estoque <= 3 ? "últimas unidades" : "em estoque",
    prazo_envio_dias: p.prazo_envio_dias,
  };
}

const buscarProdutos: Ferramenta = {
  nome: "buscar_produtos",
  capacidade: "consulta",
  efeito: "le",
  descricao:
    "Procura produtos no catálogo da loja por nome, categoria, descrição ou código. Use SEMPRE que o cliente citar ou perguntar por um produto, antes de falar de preço, estoque ou prazo. Devolve até 5 opções com preço, preço no PIX, estoque e prazo de envio. Se voltar vazio, diga que não encontrou e pergunte mais detalhes; nunca invente produto.",
  parametros: obj({ termo: texto("O que o cliente procura, nas palavras dele (ex.: 'fone bluetooth', 'relógio para corrida').") }, ["termo"]),
  async executar(args, { db }) {
    const termo = argTexto(args, "termo");
    const { data, error } = await db.rpc("buscar_produtos", { p_termo: termo, p_limite: 5 });
    if (error) throw new Error("busca no catálogo falhou: " + error.message);
    const lista = (data ?? []) as Produto[];
    return {
      produtos: lista.map(resumirProduto),
      observacao: lista.length
        ? "Mostre no máximo 2 opções por vez, com o preço no PIX. Produto sem estoque não se oferece."
        : "Nenhum produto encontrado com esse termo. Tente outra palavra ou pergunte mais detalhes ao cliente.",
    };
  },
};

const consultarEstoque: Ferramenta = {
  nome: "consultar_estoque",
  capacidade: "consulta",
  efeito: "le",
  descricao:
    "Confere estoque, preço e prazo de envio de UM produto pelo código (sku) que veio de buscar_produtos. Use antes de confirmar que tem, antes de fechar pedido, e quando o cliente perguntar 'tem em estoque?'.",
  parametros: obj({ sku: texto("Código do produto (sku) exatamente como veio de buscar_produtos.") }, ["sku"]),
  async executar(args, { db }) {
    const sku = argTexto(args, "sku");
    const campos = "sku, nome, categoria, preco, preco_pix, estoque, prazo_envio_dias, ativo";
    const { data, error } = await db.from("produtos").select(campos).eq("ativo", true).ilike("sku", sku).maybeSingle();
    if (error) throw new Error("consulta de estoque falhou: " + error.message);
    let produto = data as Produto | null;
    if (!produto) {
      // o modelo às vezes manda o nome no lugar do código: tenta a busca tolerante antes de desistir
      const { data: parecidos } = await db.rpc("buscar_produtos", { p_termo: sku, p_limite: 1 });
      produto = ((parecidos ?? []) as Produto[])[0] ?? null;
      if (!produto) throw new Error(`produto "${sku}" não encontrado; use buscar_produtos para achar o código certo`);
    }
    const r = resumirProduto(produto);
    return { ...r, observacao: r.estoque <= 0 ? "Sem estoque: não prometa; ofereça alternativa com buscar_produtos." : `Pode confirmar: ${r.estoque} unidade(s), envio em ${r.prazo_envio_dias} dia(s) útil(eis) após o pagamento.` };
  },
};

/* ── condições de pagamento e frete ── */
interface Condicao { tipo: "pagamento" | "frete"; nome: string; descricao: string | null; parcelas_max: number; juros_mensal_pct: number; desconto_pct: number; valor_minimo: number; valor: number; regioes: string | null }

const consultarCondicoes: Ferramenta = {
  nome: "consultar_condicoes_pagamento",
  capacidade: "consulta",
  efeito: "le",
  descricao:
    "Lista as formas de pagamento (PIX, cartão, parcelamento, boleto) e as regras de frete ativas na loja, com desconto, parcelas máximas, juros, valor mínimo e regiões. Use SEMPRE que o cliente perguntar de pagamento, parcelamento, desconto, frete ou prazo de entrega. Nunca cite condição que não esteja aqui.",
  parametros: obj({}),
  async executar(_args, { db }) {
    const { data, error } = await db.from("condicoes_pagamento").select("tipo, nome, descricao, parcelas_max, juros_mensal_pct, desconto_pct, valor_minimo, valor, regioes").eq("ativo", true).order("tipo").order("valor_minimo");
    if (error) throw new Error("consulta de condições falhou: " + error.message);
    const lista = (data ?? []) as Condicao[];
    const pagamento = lista.filter((c) => c.tipo === "pagamento").map((c) => ({
      nome: c.nome,
      descricao: c.descricao ?? undefined,
      parcelas_max: c.parcelas_max,
      juros_mensal_pct: Number(c.juros_mensal_pct ?? 0),
      desconto_pct: Number(c.desconto_pct ?? 0),
      pedido_minimo: Number(c.valor_minimo ?? 0) > 0 ? reais(c.valor_minimo) : undefined,
    }));
    const frete = lista.filter((c) => c.tipo === "frete").map((c) => ({
      nome: c.nome,
      descricao: c.descricao ?? undefined,
      valor: Number(c.valor ?? 0) > 0 ? reais(c.valor) : "grátis",
      pedido_minimo: Number(c.valor_minimo ?? 0) > 0 ? reais(c.valor_minimo) : undefined,
      regioes: c.regioes ?? "todas",
    }));
    return {
      pagamento,
      frete,
      observacao: lista.length ? "Escolha a regra de frete pela cidade do cliente; se não souber a cidade, pergunte antes de falar de frete." : "Nenhuma condição cadastrada: diga que vai confirmar as formas de pagamento e não invente.",
    };
  },
};

/* ── ficha do lead ── */
const atualizarLead: Ferramenta = {
  nome: "atualizar_lead",
  capacidade: "lead",
  efeito: "escreve",
  descricao:
    "Grava na ficha do cliente o que ele informou: nome, cidade, produto de interesse e valor estimado da compra. Chame assim que ele disser qualquer um desses, mesmo de passagem, mandando só os campos que ele falou. Nunca invente valor.",
  parametros: obj({
    nome: texto("Nome do cliente, como ele se apresentou."),
    cidade: texto("Cidade (e estado, se disse) de onde ele fala ou para onde quer receber."),
    produto_interesse: texto("Produto que ele quer, com o nome do catálogo quando já souber."),
    valor_potencial: numero("Valor estimado da compra em reais, se der para saber pelo produto e quantidade."),
  }),
  async executar(args, ctx) {
    const campos: Record<string, string | number> = {};
    for (const k of ["nome", "cidade", "produto_interesse"] as const) {
      const v = argTexto(args, k, false);
      if (v) campos[k] = truncar(v, 120);
    }
    const valor = argNumero(args, "valor_potencial", false);
    if (valor !== null && valor >= 0) campos.valor_potencial = Math.round(valor * 100) / 100;
    if (!Object.keys(campos).length) throw new Error("nenhum campo informado: mande nome, cidade, produto_interesse ou valor_potencial");

    const anterior: Record<string, unknown> = {};
    for (const k of Object.keys(campos)) anterior[k] = (ctx.lead as unknown as Record<string, unknown>)[k] ?? null;

    const { error } = await ctx.db.from("leads").update(campos).eq("id", ctx.lead.id);
    if (error) throw new Error("não consegui gravar na ficha: " + error.message);
    await registrarEvento(ctx.db, ctx.lead.id, "lead_atualizado", "Ficha atualizada pelo agente: " + Object.keys(campos).join(", "), { campos, anterior });
    // o contexto desta rodada passa a refletir a ficha nova (as ferramentas seguintes leem ctx.lead)
    ctx.lead = { ...ctx.lead, ...campos } as Lead;
    return { atualizado: campos, observacao: "Gravado. Não repita a pergunta sobre esses dados." };
  },
};

/* ── humano ── */
/**
 * Passa a conversa a um vendedor (etapa 7: rodízio, briefing pela IA no WhatsApp do vendedor, aviso ao cliente).
 * Quem avisa o cliente é a PRÓPRIA resposta do modelo (texto_para_cliente); o agente-sdr manda a saudação pelo
 * número do vendedor depois que a resposta sai. Sem a etapa 7 aplicada, só pausa o agente, como antes.
 */
const transferirParaHumano: Ferramenta = {
  nome: "transferir_para_humano",
  capacidade: "humano",
  efeito: "escreve",
  descricao:
    "Passa a conversa para uma pessoa da loja e pausa o agente neste cliente. Use quando ele pedir para falar com alguém, estiver irritado, reclamar de pedido já pago ou de entrega, ou quando você não souber resolver algo que importa. Depois de chamar, responda ao cliente exatamente com o texto_para_cliente que a ferramenta devolver.",
  parametros: obj({ motivo: texto("Por que está passando, em uma frase, com as palavras do cliente quando der.") }, ["motivo"]),
  async executar(args, ctx) {
    const motivo = truncar(argTexto(args, "motivo", false) || "cliente pediu para falar com uma pessoa", 200);
    const r = await transferir(ctx.db, ctx.cfg, ctx.lead, { tipo: "pediu_humano", motivo, origem: "agente", simulador: ctx.simulador, avisar_cliente: false });
    ctx.lead = { ...ctx.lead, atendimento_humano: true, vendedor_id: r.vendedor?.id ?? ctx.lead.vendedor_id ?? null };
    return {
      transferido: true,
      vendedor: r.vendedor ? r.vendedor.nome : null,
      texto_para_cliente: r.texto_para_cliente,
      instrucao: `Responda ao cliente EXATAMENTE com esta frase, sem acrescentar promessa de horário nem tentar resolver o motivo: "${r.texto_para_cliente}"`,
    };
  },
};

/* ── catálogo ── */
const FERRAMENTAS_BASE: Ferramenta[] = [buscarProdutos, consultarEstoque, consultarCondicoes, atualizarLead];

/** Catálogo desta loja: base (consulta + lead), fechamento se a etapa 5 existir, humano sempre. */
export async function catalogo(ctx: ContextoFerramenta): Promise<Ferramenta[]> {
  const fechamento = (await temTabelaPedidos(ctx.db)) ? ferramentasFechamento : [];
  return [...FERRAMENTAS_BASE, ...fechamento, transferirParaHumano];
}

/** Formato do chat completions: `{type, function:{name, description, parameters}}`. */
export function paraSchemaOpenAI(fs: Ferramenta[]): FerramentaSchema[] {
  return fs.map((f) => ({ type: "function", function: { name: f.nome, description: f.descricao, parameters: f.parametros } }));
}

function descreverChamada(nome: string, args: Record<string, unknown>): string {
  const partes = Object.entries(args ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`);
  return truncar(`Ferramenta ${nome}` + (partes.length ? ` (${partes.join(", ")})` : ""), 160);
}

function resumir(v: unknown): string {
  try { return truncar(typeof v === "string" ? v : JSON.stringify(v), 300); } catch { return truncar(String(v), 300); }
}

/**
 * Executa pelo nome, só se estiver no catálogo desta loja (o modelo inventa nome; executar por
 * aproximação seria o pior desfecho). Erro volta como {ok:false, erro} para o modelo ler e contornar.
 * Toda chamada vira lead_eventos `ferramenta_chamada` com args e resultado resumido (≤300 chars) ou erro.
 */
export async function executar(nome: string, args: Record<string, unknown>, ctx: ContextoFerramenta): Promise<ResultadoFerramenta> {
  const inicio = Date.now();
  const argsSeguros = args && typeof args === "object" ? args : {};
  const f = (await catalogo(ctx)).find((x) => x.nome === nome);
  if (!f) {
    const erro = `ferramenta "${nome}" não está disponível nesta loja`;
    await registrarEvento(ctx.db, ctx.lead.id, "ferramenta_chamada", `Ferramenta ${nome} recusada`, { ferramenta: nome, args: argsSeguros, ok: false, erro });
    return { ok: false, erro };
  }
  try {
    const resultado = await f.executar(argsSeguros, ctx);
    await registrarEvento(ctx.db, ctx.lead.id, "ferramenta_chamada", descreverChamada(nome, argsSeguros), {
      ferramenta: nome, capacidade: f.capacidade, efeito: f.efeito, args: argsSeguros, ok: true, resultado: resumir(resultado), ms: Date.now() - inicio,
    });
    return { ok: true, resultado };
  } catch (e) {
    const erro = truncar(e instanceof Error ? e.message : String(e), 300);
    console.error(`[ferramentas] ${nome} falhou: ${erro}`);
    await registrarEvento(ctx.db, ctx.lead.id, "ferramenta_chamada", `Ferramenta ${nome} falhou: ${truncar(erro, 100)}`, {
      ferramenta: nome, capacidade: f.capacidade, efeito: f.efeito, args: argsSeguros, ok: false, erro, ms: Date.now() - inicio,
    });
    return { ok: false, erro };
  }
}
