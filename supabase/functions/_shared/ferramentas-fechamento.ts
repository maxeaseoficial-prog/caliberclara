// SDR Kit · ferramentas de fechamento do agente: criar_pedido, gerar_link_pagamento (Asaas),
// consultar_pagamento e consultar_rastreio. Erro de negócio é `throw` (o catálogo devolve {ok:false, erro} ao modelo
// e marca a falha na linha do tempo); dado que falta volta como { precisa: "cidade" | "cpf" } para o agente perguntar.
import type { Db, Lead } from "./db.ts";
import { registrarEvento } from "./db.ts";
import { Asaas, DIAS_VENCIMENTO, erroPedeDocumento } from "./asaas.ts";
import type { ContextoFerramenta, Ferramenta } from "./ferramentas-tipos.ts";

// ---------------------------------------------------------------------------
// Tipos das tabelas que estas ferramentas tocam
// ---------------------------------------------------------------------------
interface Produto { id: string; sku: string; nome: string; categoria: string | null; preco: number; preco_pix: number | null; estoque: number; prazo_envio_dias: number; ativo: boolean }
interface CondicaoFrete { id: string; tipo: string; nome: string; descricao: string | null; valor_minimo: number; valor: number; regioes: string | null; ativo: boolean }
interface Pedido { id: string; numero: number; lead_id: string; status: string; subtotal: number; desconto: number; frete: number; total: number; forma_pagamento: string | null; observacao: string | null; criado_em: string; pago_em: string | null }
interface PedidoItem { id: string; pedido_id: string; produto_id: string | null; sku: string; nome: string; quantidade: number; preco_unitario: number }
interface Pagamento { id: string; pedido_id: string; provedor: string; id_externo: string | null; link: string | null; status: string; valor: number; evento_bruto: Record<string, unknown> | null; criado_em: string; confirmado_em: string | null }
interface Envio { id: string; pedido_id: string; transportadora: string | null; codigo_rastreio: string | null; url_rastreio: string | null; status: string; notificado_em: string | null }

type FormaPagamento = "pix" | "cartao" | "boleto";
type Entrega = "envio" | "retirada";

const FORMAS: FormaPagamento[] = ["pix", "cartao", "boleto"];
const ETAPAS_DEPOIS_DO_LINK = ["link_enviado", "pago", "enviado"];

// ---------------------------------------------------------------------------
// Dinheiro e texto
// ---------------------------------------------------------------------------
const arredondar = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
export const reais = (n: number): string => "R$ " + arredondar(n).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export function normalizarTexto(s: string | null | undefined): string {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// Cidade → região. Heurística: UF explícita ("Curitiba - PR", "São Paulo/SP") ou tabela de capitais,
// regiões metropolitanas e cidades grandes. Fora disso, devolve "não reconhecida" e o agente pergunta.
// ---------------------------------------------------------------------------
export type Regiao = "Sul" | "Sudeste" | "Norte" | "Nordeste" | "Centro-Oeste";

const UF_REGIAO: Record<string, Regiao> = {
  SC: "Sul", PR: "Sul", RS: "Sul",
  SP: "Sudeste", RJ: "Sudeste", MG: "Sudeste", ES: "Sudeste",
  AC: "Norte", AM: "Norte", AP: "Norte", PA: "Norte", RO: "Norte", RR: "Norte", TO: "Norte",
  AL: "Nordeste", BA: "Nordeste", CE: "Nordeste", MA: "Nordeste", PB: "Nordeste", PE: "Nordeste", PI: "Nordeste", RN: "Nordeste", SE: "Nordeste",
  DF: "Centro-Oeste", GO: "Centro-Oeste", MT: "Centro-Oeste", MS: "Centro-Oeste",
};

/** cidade normalizada → [UF, é capital ou região metropolitana?] */
const CIDADES: Record<string, [string, boolean]> = {
  // Sul: capitais e regiões metropolitanas
  "florianopolis": ["SC", true], "sao jose": ["SC", true], "palhoca": ["SC", true], "biguacu": ["SC", true],
  "curitiba": ["PR", true], "sao jose dos pinhais": ["PR", true], "pinhais": ["PR", true], "colombo": ["PR", true], "araucaria": ["PR", true],
  "porto alegre": ["RS", true], "canoas": ["RS", true], "gravatai": ["RS", true], "novo hamburgo": ["RS", true], "sao leopoldo": ["RS", true], "viamao": ["RS", true], "alvorada": ["RS", true], "cachoeirinha": ["RS", true],
  // Sudeste: capitais e regiões metropolitanas
  "sao paulo": ["SP", true], "guarulhos": ["SP", true], "osasco": ["SP", true], "santo andre": ["SP", true], "sao bernardo do campo": ["SP", true], "sao caetano do sul": ["SP", true], "diadema": ["SP", true], "maua": ["SP", true], "barueri": ["SP", true], "carapicuiba": ["SP", true], "taboao da serra": ["SP", true], "mogi das cruzes": ["SP", true], "suzano": ["SP", true], "cotia": ["SP", true], "itaquaquecetuba": ["SP", true],
  "rio de janeiro": ["RJ", true], "niteroi": ["RJ", true], "sao goncalo": ["RJ", true], "duque de caxias": ["RJ", true], "nova iguacu": ["RJ", true], "sao joao de meriti": ["RJ", true], "belford roxo": ["RJ", true], "nilopolis": ["RJ", true], "mesquita": ["RJ", true], "queimados": ["RJ", true],
  "belo horizonte": ["MG", true], "contagem": ["MG", true], "betim": ["MG", true], "nova lima": ["MG", true], "ribeirao das neves": ["MG", true], "santa luzia": ["MG", true], "ibirite": ["MG", true], "sabara": ["MG", true],
  "vitoria": ["ES", true], "vila velha": ["ES", true], "serra": ["ES", true], "cariacica": ["ES", true], "viana": ["ES", true],
  // Sul e Sudeste: cidades grandes fora das regiões metropolitanas
  "joinville": ["SC", false], "blumenau": ["SC", false], "chapeco": ["SC", false], "itajai": ["SC", false], "balneario camboriu": ["SC", false], "criciuma": ["SC", false], "lages": ["SC", false], "jaragua do sul": ["SC", false],
  "londrina": ["PR", false], "maringa": ["PR", false], "cascavel": ["PR", false], "ponta grossa": ["PR", false], "foz do iguacu": ["PR", false],
  "caxias do sul": ["RS", false], "pelotas": ["RS", false], "santa maria": ["RS", false], "passo fundo": ["RS", false],
  "campinas": ["SP", false], "sorocaba": ["SP", false], "ribeirao preto": ["SP", false], "sao jose dos campos": ["SP", false], "santos": ["SP", false], "sao jose do rio preto": ["SP", false], "piracicaba": ["SP", false], "bauru": ["SP", false], "jundiai": ["SP", false],
  "uberlandia": ["MG", false], "juiz de fora": ["MG", false], "uberaba": ["MG", false], "montes claros": ["MG", false],
  "campos dos goytacazes": ["RJ", false], "petropolis": ["RJ", false], "volta redonda": ["RJ", false],
  // Demais capitais
  "manaus": ["AM", true], "belem": ["PA", true], "porto velho": ["RO", true], "rio branco": ["AC", true], "macapa": ["AP", true], "boa vista": ["RR", true], "palmas": ["TO", true],
  "salvador": ["BA", true], "fortaleza": ["CE", true], "recife": ["PE", true], "sao luis": ["MA", true], "natal": ["RN", true], "joao pessoa": ["PB", true], "maceio": ["AL", true], "aracaju": ["SE", true], "teresina": ["PI", true],
  "brasilia": ["DF", true], "goiania": ["GO", true], "cuiaba": ["MT", true], "campo grande": ["MS", true],
  // Norte, Nordeste e Centro-Oeste: cidades grandes
  "feira de santana": ["BA", false], "caruaru": ["PE", false], "campina grande": ["PB", false], "anapolis": ["GO", false], "dourados": ["MS", false], "rondonopolis": ["MT", false], "santarem": ["PA", false], "imperatriz": ["MA", false], "juazeiro do norte": ["CE", false], "vitoria da conquista": ["BA", false],
};

export interface Localizacao { texto: string; nome: string; uf: string | null; regiao: Regiao | null; capitalOuRM: boolean; reconhecida: boolean }

export function classificarCidade(cidade: string | null | undefined): Localizacao {
  const texto = (cidade ?? "").trim();
  const base: Localizacao = { texto, nome: "", uf: null, regiao: null, capitalOuRM: false, reconhecida: false };
  if (!texto) return base;
  const m = texto.match(/^(.*?)[\s,\/-]+([A-Za-z]{2})\.?\s*$/);
  const ufTexto = m ? m[2].toUpperCase() : null;
  const uf = ufTexto && UF_REGIAO[ufTexto] ? ufTexto : null;
  const nome = normalizarTexto(uf && m ? m[1] : texto).replace(/[,\/-]+$/, "").trim();
  const tabela = CIDADES[nome];
  if (tabela) {
    const [ufTab, capital] = tabela;
    const ufFinal = uf ?? ufTab;
    return { texto, nome, uf: ufFinal, regiao: UF_REGIAO[ufFinal], capitalOuRM: capital && ufFinal === ufTab, reconhecida: true };
  }
  if (uf) return { texto, nome, uf, regiao: UF_REGIAO[uf], capitalOuRM: false, reconhecida: true };
  return { ...base, nome };
}

// ---------------------------------------------------------------------------
// Frete: escolhe a regra de condicoes_pagamento (tipo frete) que casa com a localização e o subtotal.
// ---------------------------------------------------------------------------
function palavra(texto: string, termo: string): boolean {
  return new RegExp(`(^|[^a-z])${termo.replace(/[-]/g, "\\-")}($|[^a-z])`).test(texto);
}

export function regraFreteAplica(regra: CondicaoFrete, loc: Localizacao, subtotal: number, entrega: Entrega): boolean {
  if (!regra.ativo || regra.tipo !== "frete") return false;
  if (Number(regra.valor_minimo ?? 0) > subtotal) return false;
  const ehRetirada = /retir/.test(normalizarTexto(regra.nome + " " + (regra.descricao ?? "")));
  if (ehRetirada !== (entrega === "retirada")) return false;
  const regioes = normalizarTexto(regra.regioes ?? "todas");
  if (!regioes || regioes === "todas" || regioes === "brasil") return true;
  if (loc.nome && palavra(regioes, loc.nome)) return true;
  if (loc.uf && palavra(regioes, loc.uf.toLowerCase())) return true;
  if (loc.regiao && palavra(regioes, normalizarTexto(loc.regiao))) {
    const exigeCapital = /capita|metropolitan/.test(normalizarTexto(regra.descricao ?? ""));
    return exigeCapital ? loc.capitalOuRM : true;
  }
  return false;
}

export function escolherFrete(regras: CondicaoFrete[], loc: Localizacao, subtotal: number, entrega: Entrega): CondicaoFrete | null {
  const aplicaveis = regras.filter((r) => regraFreteAplica(r, loc, subtotal, entrega));
  aplicaveis.sort((a, b) => Number(b.valor_minimo ?? 0) - Number(a.valor_minimo ?? 0) || Number(a.valor ?? 0) - Number(b.valor ?? 0));
  return aplicaveis[0] ?? null;
}

// ---------------------------------------------------------------------------
// Acesso a pedidos
// ---------------------------------------------------------------------------
async function pedidoDoLead(db: Db, lead: Lead, pedidoId?: unknown, apenasAberto = false): Promise<Pedido | null> {
  let q = db.from("pedidos").select("*").eq("lead_id", lead.id);
  if (typeof pedidoId === "string" && pedidoId.trim()) q = q.eq("id", pedidoId.trim());
  else if (apenasAberto) q = q.eq("status", "aguardando_pagamento");
  const { data, error } = await q.order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("falha ao ler pedido: " + error.message);
  return (data as Pedido | null) ?? null;
}

async function itensDoPedido(db: Db, pedidoId: string): Promise<PedidoItem[]> {
  const { data, error } = await db.from("pedido_itens").select("*").eq("pedido_id", pedidoId);
  if (error) throw new Error("falha ao ler itens: " + error.message);
  return (data ?? []) as PedidoItem[];
}

async function prazoEnvioDosItens(db: Db, itens: PedidoItem[]): Promise<number> {
  const ids = itens.map((i) => i.produto_id).filter((x): x is string => !!x);
  if (!ids.length) return 0;
  const { data } = await db.from("produtos").select("prazo_envio_dias").in("id", ids);
  return Math.max(0, ...((data ?? []) as Array<{ prazo_envio_dias: number }>).map((p) => Number(p.prazo_envio_dias ?? 0)));
}

async function ultimoPagamento(db: Db, pedidoId: string, status?: string): Promise<Pagamento | null> {
  let q = db.from("pagamentos").select("*").eq("pedido_id", pedidoId);
  if (status) q = q.eq("status", status);
  const { data } = await q.order("criado_em", { ascending: false }).limit(1).maybeSingle();
  return (data as Pagamento | null) ?? null;
}

function venceEm(p: Pagamento): string {
  const bruto = (p.evento_bruto ?? {}) as Record<string, unknown>;
  const cobranca = (bruto.cobranca ?? bruto.payment ?? bruto) as Record<string, unknown>;
  if (typeof cobranca.dueDate === "string") return cobranca.dueDate;
  return new Date(Date.parse(p.criado_em) + DIAS_VENCIMENTO * 86_400_000).toISOString().slice(0, 10);
}

async function moverParaLinkEnviado(db: Db, lead: Lead, pedido: Pedido): Promise<void> {
  if (ETAPAS_DEPOIS_DO_LINK.includes(lead.etapa)) return;
  const { error } = await db.from("leads").update({ etapa: "link_enviado" }).eq("id", lead.id);
  if (error) throw new Error("falha ao mover lead: " + error.message);
  await registrarEvento(db, lead.id, "etapa_alterada", `Etapa: ${lead.etapa} → link_enviado (pedido #${pedido.numero})`, { de: lead.etapa, para: "link_enviado", pedido_id: pedido.id });
}

// ---------------------------------------------------------------------------
// criar_pedido
// ---------------------------------------------------------------------------
interface ItemPedido { sku: string; quantidade: number }

function lerItens(args: Record<string, unknown>): ItemPedido[] {
  const brutos = Array.isArray(args.itens) ? args.itens : [];
  if (!brutos.length) throw new Error("informe ao menos um item com sku e quantidade");
  const itens: ItemPedido[] = [];
  for (const b of brutos as Array<Record<string, unknown>>) {
    const sku = String(b?.sku ?? "").trim();
    const quantidade = Math.floor(Number(b?.quantidade ?? 1));
    if (!sku) throw new Error("item sem sku");
    if (!Number.isFinite(quantidade) || quantidade < 1) throw new Error(`quantidade inválida para ${sku}`);
    const existente = itens.find((i) => i.sku === sku);
    if (existente) itens[itens.indexOf(existente)] = { sku, quantidade: existente.quantidade + quantidade };
    else itens.push({ sku, quantidade });
  }
  return itens;
}

const criarPedido: Ferramenta = {
  nome: "criar_pedido",
  descricao: "Cria o pedido do cliente com os itens confirmados (valida estoque, aplica preço PIX e frete pela cidade). Chame só depois que o cliente confirmar itens, quantidade e forma de pagamento. Se voltar {precisa:'cidade'}, pergunte a cidade (e o estado) e chame de novo informando `cidade`.",
  capacidade: "fechamento",
  efeito: "escreve",
  parametros: {
    type: "object",
    properties: {
      itens: { type: "array", minItems: 1, items: { type: "object", properties: { sku: { type: "string" }, quantidade: { type: "integer", minimum: 1 } }, required: ["sku", "quantidade"] } },
      forma_pagamento: { type: "string", enum: FORMAS, description: "pix aplica o preço no PIX; cartao ou boleto usam o preço de tabela" },
      entrega: { type: "string", enum: ["envio", "retirada"], description: "retirada só se o cliente pediu para buscar na loja" },
      cidade: { type: "string", description: "Cidade (e UF) do cliente, se ele acabou de informar e ainda não está na ficha" },
      observacao: { type: "string" },
    },
    required: ["itens", "forma_pagamento"],
  },
  async executar(args, ctx: ContextoFerramenta) {
    const { db, lead } = ctx;
    const itens = lerItens(args);
    const forma = String(args.forma_pagamento ?? "").toLowerCase() as FormaPagamento;
    if (!FORMAS.includes(forma)) throw new Error("forma_pagamento deve ser pix, cartao ou boleto");
    const entrega: Entrega = args.entrega === "retirada" ? "retirada" : "envio";

    // cidade informada agora vai para a ficha
    let cidade = lead.cidade;
    if (typeof args.cidade === "string" && args.cidade.trim()) {
      cidade = args.cidade.trim();
      await db.from("leads").update({ cidade }).eq("id", lead.id);
    }
    const loc = classificarCidade(cidade);
    if (!loc.texto) return { precisa: "cidade", mensagem: "Pergunte a cidade e o estado do cliente para calcular o frete." };
    if (!loc.reconhecida) return { precisa: "cidade", mensagem: `Não reconheci "${loc.texto}". Confirme a cidade com o estado (ex.: "${loc.texto} - SC").` };

    // produtos e estoque
    const { data: produtosData, error: prodErr } = await db.from("produtos").select("*").in("sku", itens.map((i) => i.sku));
    // o modelo às vezes inventa o código ou manda o nome: resolve pela busca tolerante e corrige o item
    let resolvidos: Produto[] = (produtosData ?? []) as Produto[];
    if (!prodErr) {
      const achados = (produtosData ?? []) as Produto[];
      for (const it of itens) {
        if (achados.some((p) => p.sku === it.sku)) continue;
        const { data: parecidos } = await db.rpc("buscar_produtos", { p_termo: it.sku, p_limite: 1 });
        const p = ((parecidos ?? []) as Produto[])[0];
        if (p && !achados.some((x) => x.sku === p.sku)) { achados.push(p); it.sku = p.sku; }
      }
      resolvidos = achados;
    }
    if (prodErr) throw new Error("falha ao ler produtos: " + prodErr.message);
    const produtos = resolvidos;
    const faltas: string[] = [];
    const linhas: Array<{ produto: Produto; quantidade: number; preco_unitario: number; preco_tabela: number }> = [];
    for (const it of itens) {
      const p = produtos.find((x) => x.sku === it.sku);
      if (!p || !p.ativo) { faltas.push(`${it.sku}: produto não encontrado no catálogo`); continue; }
      if (Number(p.estoque) < it.quantidade) { faltas.push(`${p.nome}: só ${p.estoque} em estoque, pedido de ${it.quantidade}`); continue; }
      const precoTabela = Number(p.preco);
      const precoUnit = forma === "pix" && p.preco_pix != null ? Number(p.preco_pix) : precoTabela;
      linhas.push({ produto: p, quantidade: it.quantidade, preco_unitario: precoUnit, preco_tabela: precoTabela });
    }
    if (faltas.length) throw new Error("não dá para fechar assim: " + faltas.join("; ") + ". Ofereça outra quantidade ou outro produto");

    const subtotal = arredondar(linhas.reduce((s, l) => s + l.preco_tabela * l.quantidade, 0));
    const desconto = arredondar(linhas.reduce((s, l) => s + (l.preco_tabela - l.preco_unitario) * l.quantidade, 0));

    // frete
    const { data: regrasData } = await db.from("condicoes_pagamento").select("*").eq("tipo", "frete").eq("ativo", true);
    const regra = escolherFrete((regrasData ?? []) as CondicaoFrete[], loc, subtotal - desconto, entrega);
    if (entrega === "retirada" && !regra) throw new Error(`retirada na loja não está disponível para ${loc.texto}; ofereça entrega`);
    const frete = regra ? arredondar(Number(regra.valor ?? 0)) : 0;
    const total = arredondar(subtotal - desconto + frete);

    // grava
    const { data: pedidoData, error: pedErr } = await db.from("pedidos").insert({
      lead_id: lead.id, status: "aguardando_pagamento", subtotal, desconto, frete, total, forma_pagamento: forma,
      observacao: [typeof args.observacao === "string" ? args.observacao.trim() : "", regra ? `Frete: ${regra.nome}` : "Frete: sem regra aplicável", entrega === "retirada" ? "Retirada na loja" : `Entrega em ${loc.texto}`].filter(Boolean).join(" · "),
    }).select("*").single();
    if (pedErr || !pedidoData) throw new Error("falha ao criar pedido: " + pedErr?.message);
    const pedido = pedidoData as Pedido;
    const { error: itErr } = await db.from("pedido_itens").insert(linhas.map((l) => ({ pedido_id: pedido.id, produto_id: l.produto.id, sku: l.produto.sku, nome: l.produto.nome, quantidade: l.quantidade, preco_unitario: l.preco_unitario })));
    if (itErr) throw new Error("falha ao gravar itens: " + itErr.message);

    // um carrinho aberto por vez: pedidos anteriores ainda não pagos saem de cena
    const { data: antigos } = await db.from("pedidos").select("id").eq("lead_id", lead.id).eq("status", "aguardando_pagamento").neq("id", pedido.id);
    const idsAntigos = ((antigos ?? []) as Array<{ id: string }>).map((a) => a.id);
    if (idsAntigos.length) {
      await db.from("pedidos").update({ status: "cancelado", observacao: `Substituído pelo pedido #${pedido.numero}` }).in("id", idsAntigos);
      await db.from("pagamentos").update({ status: "cancelado" }).in("pedido_id", idsAntigos).eq("status", "pendente");
    }

    const prazo = Math.max(0, ...linhas.map((l) => Number(l.produto.prazo_envio_dias ?? 0)));
    const resumo = {
      pedido_id: pedido.id,
      numero: pedido.numero,
      itens: linhas.map((l) => ({ sku: l.produto.sku, nome: l.produto.nome, quantidade: l.quantidade, preco_unitario: l.preco_unitario, preco_unitario_formatado: reais(l.preco_unitario) })),
      subtotal, desconto, frete, total,
      subtotal_formatado: reais(subtotal), desconto_formatado: reais(desconto), frete_formatado: frete === 0 ? "grátis" : reais(frete), total_formatado: reais(total),
      forma_pagamento: forma,
      frete_regra: regra?.nome ?? null,
      entrega,
      cidade: loc.texto,
      prazo_envio_dias: prazo,
      pedidos_anteriores_cancelados: idsAntigos.length,
      proximo_passo: "Confirme o total com o cliente e chame gerar_link_pagamento com este pedido_id.",
    };
    await registrarEvento(db, lead.id, "pedido_criado", `Pedido #${pedido.numero} criado: ${resumo.itens.map((i) => `${i.quantidade}x ${i.nome}`).join(", ")} · total ${resumo.total_formatado} (${forma})`, { pedido_id: pedido.id, numero: pedido.numero, total, frete, desconto, forma_pagamento: forma, frete_regra: regra?.nome ?? null });
    return resumo;
  },
};

// ---------------------------------------------------------------------------
// gerar_link_pagamento
// ---------------------------------------------------------------------------
const gerarLinkPagamento: Ferramenta = {
  nome: "gerar_link_pagamento",
  descricao: "Gera o link de pagamento (Asaas) do pedido em aberto e devolve link, total e vencimento. Envie o link ao cliente na sua resposta. Se voltar {precisa:'cpf'}, peça o CPF ao cliente e chame de novo com `cpf`. Reaproveita o link se já existir um pendente.",
  capacidade: "fechamento",
  efeito: "escreve",
  parametros: {
    type: "object",
    properties: {
      pedido_id: { type: "string", description: "Se omitido, usa o último pedido em aberto do cliente" },
      cpf: { type: "string", description: "CPF ou CNPJ do cliente, só se a ferramenta pediu" },
      forma_pagamento: { type: "string", enum: FORMAS, description: "Só se o pedido ainda não tiver forma de pagamento" },
    },
  },
  async executar(args, ctx: ContextoFerramenta) {
    const { db, lead, cfg } = ctx;
    const pedido = await pedidoDoLead(db, lead, args.pedido_id, true);
    if (!pedido) throw new Error("nenhum pedido em aberto para este cliente; crie o pedido primeiro com criar_pedido");
    if (pedido.status !== "aguardando_pagamento") throw new Error(`o pedido #${pedido.numero} está ${pedido.status.replace("_", " ")}; não dá para gerar link`);

    const existente = await ultimoPagamento(db, pedido.id, "pendente");
    if (existente?.link) {
      await moverParaLinkEnviado(db, lead, pedido);
      return { link: existente.link, total: Number(pedido.total), total_formatado: reais(Number(pedido.total)), vence_em: venceEm(existente), numero: pedido.numero, pedido_id: pedido.id, reaproveitado: true };
    }

    const asaas = await Asaas.doCofre(db); // lança "Integração asaas não configurada" se faltar a chave

    const nome = (lead.nome ?? lead.nome_whatsapp ?? "").trim() || `Cliente ${lead.telefone}`;
    const cpf = typeof args.cpf === "string" ? args.cpf : null;
    let cobranca;
    try {
      const cliente = await asaas.garantirCliente({ nome, telefone: lead.telefone, cpf, referencia: lead.id });
      cobranca = await asaas.criarCobranca({ clienteId: cliente.id, valor: Number(pedido.total), descricao: `Pedido #${pedido.numero} · ${cfg.nome_loja}`, referencia: pedido.id });
    } catch (e) {
      const msg = (e as Error).message;
      if (erroPedeDocumento(msg)) return { precisa: "cpf", mensagem: "O meio de pagamento exige CPF ou CNPJ para emitir a cobrança. Peça o CPF ao cliente e chame de novo com `cpf`." };
      throw new Error("não consegui gerar o link agora (" + msg.slice(0, 200) + "); diga ao cliente que vai confirmar e já volta");
    }

    const { error: pagErr } = await db.from("pagamentos").insert({
      pedido_id: pedido.id, provedor: "asaas", id_externo: cobranca.id, link: cobranca.link, status: "pendente", valor: Number(pedido.total),
      evento_bruto: { cobranca: cobranca.bruto, ambiente: asaas.ambiente },
    });
    if (pagErr) throw new Error("falha ao gravar pagamento: " + pagErr.message);

    if (!pedido.forma_pagamento && typeof args.forma_pagamento === "string" && FORMAS.includes(args.forma_pagamento as FormaPagamento)) {
      await db.from("pedidos").update({ forma_pagamento: args.forma_pagamento }).eq("id", pedido.id);
    }
    await moverParaLinkEnviado(db, lead, pedido);
    await registrarEvento(db, lead.id, "link_pagamento_gerado", `Link de pagamento do pedido #${pedido.numero}: ${reais(Number(pedido.total))}, vence ${cobranca.vence_em}`, { pedido_id: pedido.id, id_externo: cobranca.id, link: cobranca.link, ambiente: asaas.ambiente });
    return { link: cobranca.link, total: Number(pedido.total), total_formatado: reais(Number(pedido.total)), vence_em: cobranca.vence_em, numero: pedido.numero, pedido_id: pedido.id, reaproveitado: false };
  },
};

// ---------------------------------------------------------------------------
// consultar_pagamento
// ---------------------------------------------------------------------------
const consultarPagamento: Ferramenta = {
  nome: "consultar_pagamento",
  descricao: "Consulta no sistema o status do pedido e do pagamento (sem chamar o banco/gateway). Use quando o cliente perguntar se o pagamento caiu ou pedir o link de novo.",
  capacidade: "fechamento",
  efeito: "le",
  parametros: { type: "object", properties: { pedido_id: { type: "string", description: "Se omitido, usa o último pedido do cliente" } } },
  async executar(args, ctx: ContextoFerramenta) {
    const { db, lead } = ctx;
    const pedido = await pedidoDoLead(db, lead, args.pedido_id);
    if (!pedido) throw new Error("este cliente ainda não tem pedido");
    const pagamento = await ultimoPagamento(db, pedido.id);
    return {
      pedido_id: pedido.id,
      numero: pedido.numero,
      status_pedido: pedido.status,
      forma_pagamento: pedido.forma_pagamento,
      total: Number(pedido.total),
      total_formatado: reais(Number(pedido.total)),
      criado_em: pedido.criado_em,
      pago_em: pedido.pago_em,
      pagamento: pagamento ? { status: pagamento.status, link: pagamento.link, vence_em: venceEm(pagamento), confirmado_em: pagamento.confirmado_em } : null,
      resumo: pedido.status === "pago" || pedido.status === "enviado" || pedido.status === "entregue"
        ? `Pedido #${pedido.numero} pago${pedido.pago_em ? " em " + pedido.pago_em.slice(0, 10) : ""}.`
        : pagamento?.status === "pendente"
        ? `Pagamento do pedido #${pedido.numero} ainda não confirmado. Link: ${pagamento.link}`
        : `Pedido #${pedido.numero} está ${pedido.status.replace("_", " ")}${pagamento ? "" : " e ainda sem link de pagamento"}.`,
    };
  },
};

// ---------------------------------------------------------------------------
// consultar_rastreio
// ---------------------------------------------------------------------------
const consultarRastreio: Ferramenta = {
  nome: "consultar_rastreio",
  descricao: "Consulta o envio do pedido: código e link de rastreio se já postado; senão, o prazo de envio. Use quando o cliente perguntar por rastreio, prazo ou 'já enviou?'.",
  capacidade: "fechamento",
  efeito: "le",
  parametros: { type: "object", properties: { pedido_id: { type: "string", description: "Se omitido, usa o último pedido do cliente" } } },
  async executar(args, ctx: ContextoFerramenta) {
    const { db, lead } = ctx;
    const pedido = await pedidoDoLead(db, lead, args.pedido_id);
    if (!pedido) throw new Error("este cliente ainda não tem pedido");
    const { data: envioData } = await db.from("envios").select("*").eq("pedido_id", pedido.id).maybeSingle();
    const envio = (envioData as Envio | null) ?? null;
    if (envio?.codigo_rastreio) {
      return {
        pedido_id: pedido.id, numero: pedido.numero, status_pedido: pedido.status,
        envio: { status: envio.status, transportadora: envio.transportadora, codigo_rastreio: envio.codigo_rastreio, url_rastreio: envio.url_rastreio },
        resumo: `Pedido #${pedido.numero} postado${envio.transportadora ? " pela " + envio.transportadora : ""}. Código ${envio.codigo_rastreio}: ${envio.url_rastreio ?? ""}`.trim(),
      };
    }
    const itens = await itensDoPedido(db, pedido.id);
    const prazo = await prazoEnvioDosItens(db, itens);
    const pago = ["pago", "enviado", "entregue"].includes(pedido.status);
    return {
      pedido_id: pedido.id, numero: pedido.numero, status_pedido: pedido.status, envio: null, prazo_envio_dias: prazo, pago_em: pedido.pago_em,
      resumo: pago
        ? `Pedido #${pedido.numero} ainda não foi postado. Prazo de envio: até ${prazo} dia(s) útil(eis) após o pagamento${pedido.pago_em ? " (pago em " + pedido.pago_em.slice(0, 10) + ")" : ""}. O código de rastreio será enviado por aqui assim que postar.`
        : `Pedido #${pedido.numero} ainda não foi pago; o envio (até ${prazo} dia(s) útil(eis)) começa depois da confirmação do pagamento.`,
    };
  },
};

export const ferramentasFechamento: Ferramenta[] = [criarPedido, gerarLinkPagamento, consultarPagamento, consultarRastreio];
