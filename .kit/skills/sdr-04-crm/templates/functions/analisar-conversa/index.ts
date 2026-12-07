// SDR Kit · analisar-conversa: lê as últimas 30 mensagens do lead, pede ao modelo um JSON com sentimento,
// objeção, resumo e sinais; score e temperatura são calculados em código e a etapa só anda para a frente.
// Chamada interna (agente-sdr, whatsapp-entrada). Idempotente; falha do modelo vira evento erro e 200.
// Etapa 7: depois de gravar a análise, avalia os gatilhos de transferência (cliente frustrado, quente com objeção,
// valor alto, problema depois de pagar) e, se um disparar, passa a conversa a um vendedor com briefing.
import { json, lerJson, preflight } from "../_shared/cors.ts";
import { configuracoes, dbServico, leadPorId, registrarEvento, type Configuracoes, type Db, type Lead } from "../_shared/db.ts";
import { chatJson } from "../_shared/ia.ts";
import { exigirInterno } from "../_shared/ambiente.ts";
import { truncar } from "../_shared/texto.ts";
import { temTabelaPedidos } from "../_shared/ferramentas.ts";
import { avaliarGatilhos, transferir } from "../_shared/transferencia.ts";

const FUNCAO = "analisar-conversa";
const VERSAO = "20260907-1300";
const MENSAGENS_MAX = 30;
const TAMANHO_MENSAGEM_MAX = 400;
const SCORE_QUALIFICADO = 50;
const TEMPERATURA_MORNO = 35;
const TEMPERATURA_QUENTE = 70;

const SENTIMENTOS = ["positivo", "neutro", "negativo", "frustrado"] as const;
const OBJECOES = ["preco", "prazo", "confianca", "indecisao", "nenhuma"] as const;
const GRAUS = [0, 10, 20] as const;
const SINAIS = ["informou_produto", "perguntou_preco", "perguntou_estoque", "perguntou_pagamento", "informou_cidade", "pediu_link", "disse_so_olhando"] as const;
/** Etapas que a análise não mexe: já passaram do ponto em que o score decide. */
const ETAPAS_TRAVADAS = new Set(["link_enviado", "pago", "enviado", "perdido", "em_nutricao"]);

type Sentimento = typeof SENTIMENTOS[number];
type Objecao = typeof OBJECOES[number];
type Grau = typeof GRAUS[number];
type Sinal = typeof SINAIS[number];
type Sinais = Record<Sinal, boolean>;

interface Analise {
  sentimento: Sentimento; objecao: Objecao; resumo: string; proxima_acao: string;
  produto_interesse: string | null; valor_potencial: number | null; sinais: Sinais; urgencia: Grau; intencao: Grau;
}
interface Mensagem { direcao: "entrada" | "saida"; conteudo: string; autor: string; origem?: string; criado_em: string }

const PESOS: Record<Sinal, number> = {
  informou_produto: 15, perguntou_preco: 10, perguntou_estoque: 15, perguntou_pagamento: 20, informou_cidade: 10, pediu_link: 25, disse_so_olhando: -15,
};

/* ── prompt ── */
function sistema(cfg: Configuracoes): string {
  return `Você analisa conversas de WhatsApp entre um cliente e a loja ${cfg.nome_loja} e devolve APENAS um JSON com o formato exato abaixo, sem texto fora dele.
{
  "sentimento": "positivo" | "neutro" | "negativo" | "frustrado",
  "objecao": "preco" | "prazo" | "confianca" | "indecisao" | "nenhuma",
  "resumo": "até 4 linhas, no formato: quer X, está em Y, falta Z",
  "proxima_acao": "uma frase com o próximo passo concreto para a loja ou para o agente",
  "produto_interesse": "nome do produto que o cliente quer, com o nome do catálogo quando aparecer na conversa, ou null",
  "valor_potencial": número em reais do que ele tende a comprar (preço citado vezes quantidade), ou null,
  "sinais": {
    "informou_produto": true/false,
    "perguntou_preco": true/false,
    "perguntou_estoque": true/false,
    "perguntou_pagamento": true/false,
    "informou_cidade": true/false,
    "pediu_link": true/false,
    "disse_so_olhando": true/false
  },
  "urgencia": 0 | 10 | 20,
  "intencao": 0 | 10 | 20
}
Critérios
- sentimento: frustrado = reclamação, irritação, problema com pedido ou pedido para falar com uma pessoa; negativo = achou caro, desanimou, recusou; positivo = animado, agradeceu, quer avançar.
- objecao: o que impede de fechar AGORA. preco (caro, desconto), prazo (entrega demora), confianca (dúvida se a loja é séria, se o produto é bom), indecisao (vai pensar, comparar), nenhuma.
- sinais: só true quando o CLIENTE fez isso na conversa. perguntou_pagamento inclui parcelamento, PIX, boleto. pediu_link = pediu o link, disse "fecho", "quero comprar", "manda o PIX". disse_so_olhando = "só olhando", "só curiosidade", "depois eu vejo".
- urgencia: 0 sem prazo; 10 quer em breve; 20 precisa hoje, amanhã ou esta semana.
- intencao: 0 só olhando ou curioso; 10 comparando ou considerando; 20 decidido, pediu para fechar.
- Baseie-se só na conversa e na ficha. Não invente produto nem valor. Se não houver mensagem do cliente, use neutro, nenhuma, sinais todos false, 0 e 0.
- Responda em português.`;
}

function transcricao(msgs: Mensagem[], fuso: string): string {
  const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const rotulo = (m: Mensagem) => m.direcao === "entrada" ? "cliente" : m.autor === "humano" ? "atendente" : m.autor === "regua" ? "automática" : m.autor === "sistema" ? "sistema" : "agente";
  return msgs.map((m) => `[${rotulo(m)} ${fmt.format(new Date(m.criado_em))}] ${truncar((m.conteudo ?? "").replace(/\s+/g, " ").trim(), TAMANHO_MENSAGEM_MAX)}`).join("\n");
}

function fichaAtual(lead: Lead): string {
  return [
    `Nome: ${lead.nome ?? lead.nome_whatsapp ?? "não informado"}`,
    `Cidade: ${lead.cidade ?? "não informada"}`,
    `Etapa: ${lead.etapa}`,
    `Produto de interesse registrado: ${lead.produto_interesse ?? "nenhum"}`,
    lead.resumo_ia ? `Resumo anterior: ${lead.resumo_ia}` : null,
  ].filter(Boolean).join("\n");
}

/* ── normalização: o modelo devolve o que quer; a gente aceita só o que está no contrato ── */
function escolher<T extends string | number>(v: unknown, opcoes: readonly T[], padrao: T): T {
  return (opcoes as readonly unknown[]).includes(v) ? (v as T) : padrao;
}

function normalizar(bruto: Record<string, unknown>): Analise {
  const s = (bruto.sinais && typeof bruto.sinais === "object" ? bruto.sinais : {}) as Record<string, unknown>;
  const sinais = Object.fromEntries(SINAIS.map((k) => [k, s[k] === true])) as Sinais;
  const valor = typeof bruto.valor_potencial === "number" ? bruto.valor_potencial : typeof bruto.valor_potencial === "string" ? Number(String(bruto.valor_potencial).replace(",", ".")) : NaN;
  const produto = typeof bruto.produto_interesse === "string" ? bruto.produto_interesse.trim() : "";
  return {
    sentimento: escolher(bruto.sentimento, SENTIMENTOS, "neutro"),
    objecao: escolher(bruto.objecao, OBJECOES, "nenhuma"),
    resumo: truncar(typeof bruto.resumo === "string" ? bruto.resumo.trim() : "", 600),
    proxima_acao: truncar(typeof bruto.proxima_acao === "string" ? bruto.proxima_acao.trim() : "", 300),
    produto_interesse: produto && produto.toLowerCase() !== "null" ? truncar(produto, 120) : null,
    valor_potencial: Number.isFinite(valor) && valor >= 0 ? Math.round(valor * 100) / 100 : null,
    sinais,
    urgencia: escolher(Number(bruto.urgencia), GRAUS, 0),
    intencao: escolher(Number(bruto.intencao), GRAUS, 0),
  };
}

/* ── score e temperatura, em código (o modelo só dá os sinais) ── */
function calcularScore(a: Analise, pedidoPago: boolean): number {
  if (pedidoPago) return 100;
  let s = 0;
  for (const k of SINAIS) if (a.sinais[k]) s += PESOS[k];
  s += a.urgencia + a.intencao;
  if (a.sentimento === "negativo" || a.sentimento === "frustrado") s -= 10;
  return Math.max(0, Math.min(100, s));
}

function temperaturaDe(score: number): "frio" | "morno" | "quente" {
  return score >= TEMPERATURA_QUENTE ? "quente" : score >= TEMPERATURA_MORNO ? "morno" : "frio";
}

function proximaEtapa(atual: string, score: number): string {
  if (ETAPAS_TRAVADAS.has(atual)) return atual;
  if (atual === "em_qualificacao" && score >= SCORE_QUALIFICADO) return "qualificado";
  return atual;
}

async function temPedidoPago(db: Db, leadId: string): Promise<boolean> {
  if (!(await temTabelaPedidos(db))) return false;
  const { data } = await db.from("pedidos").select("id").eq("lead_id", leadId).in("status", ["pago", "enviado", "entregue"]).limit(1);
  return !!data?.length;
}

/* ── fluxo ── */
async function analisar(db: Db, leadId: string) {
  const [cfg, lead] = await Promise.all([configuracoes(db), leadPorId(db, leadId)]);
  const { data, error } = await db.from("mensagens").select("direcao, conteudo, autor, origem, criado_em")
    .eq("lead_id", lead.id).order("criado_em", { ascending: false }).limit(MENSAGENS_MAX);
  if (error) throw new Error("não consegui ler as mensagens: " + error.message);
  const msgs = ((data ?? []) as Mensagem[]).filter((m) => (m.conteudo ?? "").trim()).reverse();
  if (!msgs.length) return { ok: true, analisou: false, motivo: "sem_mensagens" };

  const bruto = await chatJson<Record<string, unknown>>(db, {
    modelo: cfg.modelo_ia,
    temperatura: 0.1,
    maxTokens: 600,
    mensagens: [
      { role: "system", content: sistema(cfg) },
      { role: "user", content: `Ficha atual\n${fichaAtual(lead)}\n\nConversa (da mais antiga para a mais recente)\n${transcricao(msgs, cfg.fuso)}` },
    ],
  });
  const a = normalizar(bruto);

  const pedidoPago = await temPedidoPago(db, lead.id);
  const score = calcularScore(a, pedidoPago);
  const temperatura = temperaturaDe(score);
  const etapa = proximaEtapa(lead.etapa, score);

  const patch: Record<string, unknown> = {
    sentimento: a.sentimento, objecao: a.objecao, score, temperatura, etapa,
    resumo_ia: a.resumo || lead.resumo_ia, proxima_acao: a.proxima_acao || lead.proxima_acao,
  };
  // o que o agente gravou com atualizar_lead não é apagado por um null do analisador
  if (a.produto_interesse) patch.produto_interesse = a.produto_interesse;
  if (a.valor_potencial !== null) patch.valor_potencial = a.valor_potencial;

  const { error: eUp } = await db.from("leads").update(patch).eq("id", lead.id);
  if (eUp) throw new Error("não consegui gravar a análise: " + eUp.message);

  const alteracoes: string[] = [];
  const dados = { sinais: a.sinais, urgencia: a.urgencia, intencao: a.intencao, pedido_pago: pedidoPago };
  if (score !== lead.score) {
    alteracoes.push("score");
    await registrarEvento(db, lead.id, "score_alterado", `Score: ${lead.score} → ${score}`, { anterior: lead.score, novo: score, ...dados });
  }
  if (temperatura !== lead.temperatura) {
    alteracoes.push("temperatura");
    await registrarEvento(db, lead.id, "temperatura_alterada", `Temperatura: ${lead.temperatura} → ${temperatura}`, { anterior: lead.temperatura, novo: temperatura, score });
  }
  if (etapa !== lead.etapa) {
    alteracoes.push("etapa");
    await registrarEvento(db, lead.id, "etapa_alterada", `Etapa: ${lead.etapa} → ${etapa} (score ${score})`, { anterior: lead.etapa, novo: etapa, score, motivo: "score" });
  }
  if (a.sentimento !== lead.sentimento) {
    alteracoes.push("sentimento");
    await registrarEvento(db, lead.id, "sentimento_alterado", `Sentimento: ${lead.sentimento ?? "sem análise"} → ${a.sentimento}`, { anterior: lead.sentimento, novo: a.sentimento, objecao: a.objecao });
  }

  const transferencia = await transferirSePrecisar(db, cfg, { ...lead, ...patch } as Lead, a, msgs, pedidoPago);

  return { ok: true, analisou: true, score, temperatura, etapa, sentimento: a.sentimento, objecao: a.objecao, resumo: a.resumo, proxima_acao: a.proxima_acao, alteracoes, transferencia };
}

/** Gatilhos que dependem da análise (etapa 7). Sem a etapa aplicada, avaliarGatilhos devolve null. Nunca derruba a análise. */
async function transferirSePrecisar(db: Db, cfg: Configuracoes, lead: Lead, a: Analise, msgs: Mensagem[], pedidoPago: boolean): Promise<Record<string, unknown> | null> {
  try {
    const ultimaDoCliente = [...msgs].reverse().find((m) => m.direcao === "entrada")?.conteudo ?? "";
    const disparo = await avaliarGatilhos(db, cfg, lead, {
      analise: { sentimento: a.sentimento, objecao: a.objecao, temperatura: lead.temperatura, valor_potencial: a.valor_potencial ?? lead.valor_potencial ?? null },
      texto_cliente: ultimaDoCliente,
      pedido_pago: pedidoPago,
    });
    if (!disparo) return null;
    // lead do simulador: transferência e briefing ficam no banco e na linha do tempo; nada sai pelo WhatsApp
    const simulador = msgs[msgs.length - 1]?.origem === "simulador";
    const r = await transferir(db, cfg, lead, { gatilho_id: disparo.gatilho.id, motivo: disparo.motivo, origem: "analise", avisar_cliente: true, simulador });
    return { id: r.transferencia?.id ?? null, gatilho: disparo.gatilho.nome, motivo: disparo.motivo, vendedor: r.vendedor?.nome ?? null, nova: r.nova };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    console.error(`[${FUNCAO}] transferência:`, erro);
    await registrarEvento(db, lead.id, "erro", `Transferência pela análise falhou: ${truncar(erro, 200)}`, { funcao: FUNCAO });
    return null;
  }
}

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("ping")) return json({ funcao: FUNCAO, versao: VERSAO });
  if (req.method !== "POST") return json({ ok: false, erro: "use POST" }, 405);

  let db: Db;
  try { db = dbServico(); } catch (e) { return json({ ok: false, erro: (e as Error).message }, 500); }
  if (!(await exigirInterno(req, db))) return json({ ok: false, erro: "não autorizado" }, 401);

  const corpo = await lerJson<{ lead_id?: string }>(req);
  const leadId = typeof corpo.lead_id === "string" ? corpo.lead_id.trim() : "";
  if (!leadId) return json({ ok: false, erro: "lead_id obrigatório" }, 400);

  try {
    return json(await analisar(db, leadId));
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    console.error(`[${FUNCAO}]`, erro);
    // tolerante: a análise é complementar; quem chamou não precisa falhar por causa dela
    await registrarEvento(db, leadId, "erro", truncar(erro, 300), { funcao: FUNCAO });
    return json({ ok: false, erro });
  }
});
