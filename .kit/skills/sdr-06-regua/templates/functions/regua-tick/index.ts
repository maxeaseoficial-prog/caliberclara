// SDR Kit · regua-tick: a cada 15 min (cron) inscreve leads parados na sequência certa (sem resposta, preço,
// link não pago) e envia o próximo passo vencido, escrito pela IA como continuação da conversa (autor "regua").
// Interna (x-token-interno). Body opcional { inscricao_id, forcar: true } executa um passo agora (botão "Enviar passo agora").
import { agoraSaoPaulo, configuracoes, dentroDoHorario, dbServico, leadPorId, registrarEvento, type Configuracoes, type Db, type Lead } from "../_shared/db.ts";
import { exigirInternoOuUsuario, chamarFuncao } from "../_shared/ambiente.ts";
import { json, lerJson, preflight } from "../_shared/cors.ts";
import { chat, type MensagemIA } from "../_shared/ia.ts";
import { limparParaWhatsApp, truncar } from "../_shared/texto.ts";

const FUNCAO = "regua-tick";
const VERSAO = "20260907-1210";
const LIMITE_ENVIOS = 50;
const LIMITE_INSCRICOES = 200;
const HORAS_LINK_NAO_PAGO = 2;
const HORAS_SEM_REINSCREVER = 24;
const MENSAGENS_DE_CONTEXTO = 6;
const MINUTOS_RETENTATIVA = 30;
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;

type Gatilho = "sem_resposta" | "objecao_preco" | "link_nao_pago";
interface Sequencia { id: string; nome: string; gatilho: Gatilho; ativa: boolean; max_mensagens_por_dia: number; respeitar_horario: boolean }
interface Passo { id: string; sequencia_id: string; ordem: number; atraso_horas: number; objetivo: string }
interface SequenciaComPassos { seq: Sequencia; passos: Passo[] }
interface Catalogo { porId: Map<string, SequenciaComPassos>; porGatilho: Map<Gatilho, SequenciaComPassos> }
interface Inscricao { id: string; lead_id: string; sequencia_id: string; passo_atual: number; proximo_envio_em: string | null; status: string; ultimo_envio_em: string | null; criado_em: string }
interface Produto { id: string; sku: string; nome: string; categoria: string | null; preco: number; preco_pix: number | null; estoque: number; prazo_envio_dias: number }
interface CondicaoPagamento { nome: string; descricao: string | null; parcelas_max: number; juros_mensal_pct: number; desconto_pct: number; valor_minimo: number }
interface PedidoAberto { id: string; numero: number; total: number; criado_em: string; lead_id: string }
type Resultado = { acao: "enviado" | "adiado" | "cancelado" | "concluido" | "erro" | "ignorado"; detalhe: string; inscricao_id: string };

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("ping")) return json({ funcao: FUNCAO, versao: VERSAO });

  let db: Db | null = null;
  try {
    db = dbServico();
    if (!(await exigirInternoOuUsuario(req, db))) return json({ erro: "nao autorizado" }, 401);
    const corpo = await lerJson<{ inscricao_id?: string; forcar?: boolean }>(req);
    const cfg = await configuracoes(db);
    const catalogo = await carregarSequencias(db);

    if (corpo.inscricao_id) {
      const { data } = await db.from("inscricoes_regua").select("*").eq("id", corpo.inscricao_id).maybeSingle();
      if (!data) return json({ erro: "inscricao nao encontrada" }, 404);
      const r = await executarPasso(db, cfg, catalogo, data as Inscricao, corpo.forcar === true);
      return json({ ok: r.acao !== "erro", funcao: FUNCAO, versao: VERSAO, resultado: r });
    }

    const inscritos = await inscreverLeadsParados(db, cfg, catalogo);
    const envios = await processarVencidas(db, cfg, catalogo);
    return json({ ok: true, funcao: FUNCAO, versao: VERSAO, inscritos, ...envios });
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    console.error(FUNCAO, msg);
    if (db) await registrarEvento(db, null, "erro", `${FUNCAO}: ${msg}`, { funcao: FUNCAO });
    return json({ ok: false, erro: msg }, 500);
  }
});

// ---------------------------------------------------------------------------
// Sequências
// ---------------------------------------------------------------------------
async function carregarSequencias(db: Db): Promise<Catalogo> {
  const { data: seqs, error } = await db.from("sequencias").select("*").eq("ativa", true);
  if (error) throw new Error("falha ao ler sequencias: " + error.message);
  const ids = ((seqs ?? []) as Sequencia[]).map((s) => s.id);
  const { data: passos } = ids.length ? await db.from("sequencia_passos").select("*").in("sequencia_id", ids).order("ordem") : { data: [] };
  const porId = new Map<string, SequenciaComPassos>();
  const porGatilho = new Map<Gatilho, SequenciaComPassos>();
  for (const s of (seqs ?? []) as Sequencia[]) {
    const item = { seq: s, passos: ((passos ?? []) as Passo[]).filter((p) => p.sequencia_id === s.id) };
    porId.set(s.id, item);
    if (item.passos.length && !porGatilho.has(s.gatilho)) porGatilho.set(s.gatilho, item);
  }
  return { porId, porGatilho };
}

// ---------------------------------------------------------------------------
// (1) Inscrição
// ---------------------------------------------------------------------------
async function leadsBloqueadosParaInscricao(db: Db, leadIds: string[]): Promise<Set<string>> {
  const bloqueados = new Set<string>();
  if (!leadIds.length) return bloqueados;
  const recente = new Date(Date.now() - HORAS_SEM_REINSCREVER * HORA_MS).toISOString();
  const { data } = await db.from("inscricoes_regua").select("lead_id, status, criado_em").in("lead_id", leadIds).or(`status.eq.ativa,criado_em.gte.${recente}`);
  for (const i of (data ?? []) as Array<{ lead_id: string }>) bloqueados.add(i.lead_id);
  return bloqueados;
}

async function inscrever(db: Db, lead: Lead, item: SequenciaComPassos, motivo: string, moverParaNutricao: boolean): Promise<boolean> {
  const primeiro = item.passos[0];
  const proximo = new Date(Date.now() + Number(primeiro.atraso_horas) * HORA_MS).toISOString();
  const { data, error } = await db.from("inscricoes_regua").insert({ lead_id: lead.id, sequencia_id: item.seq.id, passo_atual: 0, proximo_envio_em: proximo, status: "ativa" }).select("id").single();
  if (error || !data) { console.warn("inscricao nao criada", lead.id, error?.message); return false; }
  if (moverParaNutricao && lead.etapa !== "em_nutricao") {
    await db.from("leads").update({ etapa: "em_nutricao" }).eq("id", lead.id);
    await registrarEvento(db, lead.id, "etapa_alterada", `Etapa: ${lead.etapa} → em_nutricao (régua "${item.seq.nome}")`, { de: lead.etapa, para: "em_nutricao", inscricao_id: data.id });
  }
  await registrarEvento(db, lead.id, "regua_inscrito", `Inscrito na régua "${item.seq.nome}" (${motivo}); primeiro passo em ${primeiro.atraso_horas} h`, { inscricao_id: data.id, sequencia_id: item.seq.id, sequencia: item.seq.nome, motivo, proximo_envio_em: proximo });
  return true;
}

async function inscreverLeadsParados(db: Db, cfg: Configuracoes, catalogo: Catalogo): Promise<{ sem_resposta: number; preco: number; link_nao_pago: number }> {
  const contagem = { sem_resposta: 0, preco: 0, link_nao_pago: 0 };

  // a) parou de responder depois de o agente falar
  const limite = new Date(Date.now() - Number(cfg.horas_sem_resposta_para_regua ?? 6) * HORA_MS).toISOString();
  const { data: parados } = await db.from("leads").select("*")
    .in("etapa", ["em_qualificacao", "qualificado"])
    .lt("ultima_mensagem_em", limite)
    .not("ultima_resposta_agente_em", "is", null)
    .eq("nao_contatar", false).eq("atendimento_humano", false)
    .order("ultima_mensagem_em", { ascending: false }).limit(LIMITE_INSCRICOES);
  const leadsParados = (parados ?? []) as Lead[];
  const bloqueadosA = await leadsBloqueadosParaInscricao(db, leadsParados.map((l) => l.id));
  for (const lead of leadsParados) {
    if (bloqueadosA.has(lead.id)) continue;
    const preco = lead.objecao === "preco";
    const item = (preco ? catalogo.porGatilho.get("objecao_preco") : null) ?? catalogo.porGatilho.get("sem_resposta");
    if (!item) continue;
    if (await inscrever(db, lead, item, preco ? "objeção de preço" : "sem resposta", true)) {
      if (item.seq.gatilho === "objecao_preco") contagem.preco++; else contagem.sem_resposta++;
    }
  }

  // b) recebeu o link e não pagou
  const itemLink = catalogo.porGatilho.get("link_nao_pago");
  if (itemLink) {
    const limiteLink = new Date(Date.now() - HORAS_LINK_NAO_PAGO * HORA_MS).toISOString();
    const { data: pedidos } = await db.from("pedidos").select("id, numero, total, criado_em, lead_id").eq("status", "aguardando_pagamento").lt("criado_em", limiteLink).limit(LIMITE_INSCRICOES);
    const leadIds = [...new Set(((pedidos ?? []) as PedidoAberto[]).map((p) => p.lead_id))];
    if (leadIds.length) {
      const { data: leadsLink } = await db.from("leads").select("*").in("id", leadIds).eq("etapa", "link_enviado").eq("nao_contatar", false).eq("atendimento_humano", false);
      const lista = (leadsLink ?? []) as Lead[];
      const bloqueadosB = await leadsBloqueadosParaInscricao(db, lista.map((l) => l.id));
      for (const lead of lista) {
        if (bloqueadosB.has(lead.id)) continue;
        if (await inscrever(db, lead, itemLink, "link enviado e não pago", false)) contagem.link_nao_pago++;
      }
    }
  }
  return contagem;
}

// ---------------------------------------------------------------------------
// (2) Envio
// ---------------------------------------------------------------------------
async function processarVencidas(db: Db, cfg: Configuracoes, catalogo: Catalogo): Promise<{ enviados: number; adiados: number; cancelados: number; concluidos: number; erros: number; vencidas: number }> {
  const agora = new Date().toISOString();
  const { data, error } = await db.from("inscricoes_regua").select("*").eq("status", "ativa").lte("proximo_envio_em", agora).order("proximo_envio_em").limit(LIMITE_ENVIOS);
  if (error) throw new Error("falha ao ler inscricoes: " + error.message);
  const tot = { enviados: 0, adiados: 0, cancelados: 0, concluidos: 0, erros: 0, vencidas: (data ?? []).length };
  for (const insc of (data ?? []) as Inscricao[]) {
    const r = await executarPasso(db, cfg, catalogo, insc, false);
    if (r.acao === "enviado") tot.enviados++;
    else if (r.acao === "adiado") tot.adiados++;
    else if (r.acao === "cancelado") tot.cancelados++;
    else if (r.acao === "concluido") tot.concluidos++;
    else if (r.acao === "erro") tot.erros++;
  }
  return tot;
}

async function cancelar(db: Db, insc: Inscricao, lead: Lead | null, motivo: string, nome: string): Promise<Resultado> {
  const { error } = await db.rpc("cancelar_regua", { p_lead_id: insc.lead_id, p_motivo: motivo });
  if (error) await db.from("inscricoes_regua").update({ status: "cancelada", motivo_cancelamento: motivo }).eq("id", insc.id);
  await registrarEvento(db, lead?.id ?? insc.lead_id, "regua_cancelada", `Régua "${nome}" cancelada: ${motivo}`, { inscricao_id: insc.id, motivo });
  return { acao: "cancelado", detalhe: motivo, inscricao_id: insc.id };
}

async function adiar(db: Db, insc: Inscricao, quando: Date, motivo: string): Promise<Resultado> {
  await db.from("inscricoes_regua").update({ proximo_envio_em: quando.toISOString() }).eq("id", insc.id);
  return { acao: "adiado", detalhe: `${motivo}; próximo envio ${quando.toISOString()}`, inscricao_id: insc.id };
}

async function concluir(db: Db, insc: Inscricao, lead: Lead, nome: string, passoFinal: number): Promise<Resultado> {
  await db.from("inscricoes_regua").update({ status: "concluida", passo_atual: passoFinal, proximo_envio_em: null }).eq("id", insc.id);
  await registrarEvento(db, lead.id, "regua_concluida", `Régua "${nome}" concluída sem resposta`, { inscricao_id: insc.id });
  if (!["pago", "enviado", "perdido"].includes(lead.etapa)) {
    await db.from("leads").update({ etapa: "perdido" }).eq("id", lead.id);
    await registrarEvento(db, lead.id, "etapa_alterada", `Etapa: ${lead.etapa} → perdido (régua "${nome}" terminou sem resposta)`, { de: lead.etapa, para: "perdido", inscricao_id: insc.id });
  }
  return { acao: "concluido", detalhe: "último passo enviado; lead → perdido", inscricao_id: insc.id };
}

async function executarPasso(db: Db, cfg: Configuracoes, catalogo: Catalogo, insc: Inscricao, forcar: boolean): Promise<Resultado> {
  if (insc.status !== "ativa") return { acao: "ignorado", detalhe: `inscrição está ${insc.status}`, inscricao_id: insc.id };
  const item = catalogo.porId.get(insc.sequencia_id);
  const lead = await leadPorId(db, insc.lead_id).catch(() => null);
  if (!lead) return cancelar(db, insc, null, "lead_inexistente", "?");
  if (!item) return cancelar(db, insc, lead, "sequencia_inativa", "?");
  const nome = item.seq.nome;

  // guardas: a régua nunca fala com quem não deve
  if (lead.nao_contatar) return cancelar(db, insc, lead, "opt-out", nome);
  if (lead.atendimento_humano) return cancelar(db, insc, lead, "humano", nome);
  if (["pago", "enviado"].includes(lead.etapa)) return cancelar(db, insc, lead, "comprou", nome);
  if (lead.ultima_mensagem_em && Date.parse(lead.ultima_mensagem_em) > Date.parse(insc.criado_em)) return cancelar(db, insc, lead, "respondeu", nome);
  let pedidoAberto: PedidoAberto | null = null;
  if (item.seq.gatilho === "link_nao_pago") {
    const { data } = await db.from("pedidos").select("id, numero, total, criado_em, lead_id").eq("lead_id", lead.id).eq("status", "aguardando_pagamento").order("criado_em", { ascending: false }).limit(1).maybeSingle();
    pedidoAberto = (data as PedidoAberto | null) ?? null;
    if (!pedidoAberto) return cancelar(db, insc, lead, "pedido_encerrado", nome);
  }

  const passo = item.passos.find((p) => p.ordem > insc.passo_atual);
  if (!passo) return concluir(db, insc, lead, nome, insc.passo_atual);
  const seguinte = item.passos.find((p) => p.ordem > passo.ordem);

  if (!forcar) {
    if (item.seq.respeitar_horario && !dentroDoHorario(cfg)) return adiar(db, insc, proximoInicioDoHorario(cfg), "fora do horário");
    const intervalo = DIA_MS / Math.max(1, Number(item.seq.max_mensagens_por_dia ?? 1));
    if (insc.ultimo_envio_em && Date.now() - Date.parse(insc.ultimo_envio_em) < intervalo) {
      return adiar(db, insc, new Date(Date.parse(insc.ultimo_envio_em) + intervalo), "limite de mensagens por dia");
    }
  }

  let texto: string;
  try {
    texto = await escreverPasso(db, cfg, lead, item, passo, pedidoAberto);
  } catch (e) {
    const msg = (e as Error).message;
    await registrarEvento(db, lead.id, "erro", `Régua "${nome}", passo ${passo.ordem}: IA não escreveu (${msg})`, { inscricao_id: insc.id });
    await adiar(db, insc, new Date(Date.now() + MINUTOS_RETENTATIVA * 60_000), "ia falhou");
    return { acao: "erro", detalhe: msg, inscricao_id: insc.id };
  }

  const envio = await enviarWhatsApp(db, { lead_id: lead.id, texto, autor: "regua" });
  if (!envio.enviado) {
    // bloqueio de configuração (modo_teste, nao_contatar) não é erro: opt-out cancela, o resto espera um dia
    if (envio.motivo === "nao_contatar") return cancelar(db, insc, lead, "opt-out", nome);
    if (envio.motivo) return adiar(db, insc, new Date(Date.now() + DIA_MS), `bloqueado: ${envio.motivo}`);
    const msg = envio.erro ?? "whatsapp-envio sem resposta";
    await registrarEvento(db, lead.id, "erro", `Régua "${nome}", passo ${passo.ordem}: envio falhou (${msg})`, { inscricao_id: insc.id });
    await adiar(db, insc, new Date(Date.now() + MINUTOS_RETENTATIVA * 60_000), "envio falhou");
    return { acao: "erro", detalhe: msg, inscricao_id: insc.id };
  }

  const agora = new Date();
  const proximo = seguinte ? new Date(agora.getTime() + Number(seguinte.atraso_horas) * HORA_MS).toISOString() : null;
  await db.from("inscricoes_regua").update({ passo_atual: passo.ordem, ultimo_envio_em: agora.toISOString(), proximo_envio_em: proximo }).eq("id", insc.id);
  await registrarEvento(db, lead.id, "regua_enviada", `Régua "${nome}", passo ${passo.ordem}/${item.passos.length}: ${truncar(texto, 140)}`, { inscricao_id: insc.id, sequencia: nome, passo: passo.ordem, objetivo: passo.objetivo, texto, forcado: forcar, proximo_envio_em: proximo });
  if (!seguinte) return concluir(db, insc, lead, nome, passo.ordem);
  return { acao: "enviado", detalhe: `passo ${passo.ordem}; próximo ${proximo}`, inscricao_id: insc.id };
}

/** whatsapp-envio responde 200 com { enviado, motivo?, erro? }: bloqueio de configuração vem em motivo, falha em erro. */
async function enviarWhatsApp(db: Db, corpo: { lead_id: string; texto: string; autor: "regua" }): Promise<{ enviado: boolean; motivo?: string; erro?: string }> {
  try {
    const r = await chamarFuncao(db, "whatsapp-envio", corpo);
    if (!r) return { enviado: false, erro: "sem resposta" };
    const txt = await r.text();
    let j: Record<string, unknown> = {};
    try { j = JSON.parse(txt); } catch { /* corpo não-JSON */ }
    if (!r.ok) return { enviado: false, erro: `whatsapp-envio ${r.status}: ${String(j.erro ?? txt).slice(0, 200)}` };
    return { enviado: j.enviado === true, motivo: typeof j.motivo === "string" ? j.motivo : undefined, erro: typeof j.erro === "string" ? j.erro : undefined };
  } catch (e) {
    return { enviado: false, erro: (e as Error).message };
  }
}

// ---------------------------------------------------------------------------
// Horário
// ---------------------------------------------------------------------------
/** Próximo instante em que o relógio da loja (cfg.fuso) marca horario_inicio. */
export function proximoInicioDoHorario(cfg: Configuracoes, agora = new Date()): Date {
  const partes = new Intl.DateTimeFormat("en-US", { timeZone: cfg.fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(agora);
  const g = (t: string) => Number(partes.find((p) => p.type === t)?.value ?? "0");
  const localComoUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second"));
  const deslocamento = localComoUtc - agora.getTime();
  const [h, m] = cfg.horario_inicio.slice(0, 5).split(":").map(Number);
  let alvo = Date.UTC(g("year"), g("month") - 1, g("day"), h, m, 0);
  if (alvo <= localComoUtc) alvo += DIA_MS;
  return new Date(alvo - deslocamento);
}

// ---------------------------------------------------------------------------
// Texto do passo: persona + objetivo + dados reais (ficha, produto, condições, últimas mensagens)
// ---------------------------------------------------------------------------
const reais = (n: number): string => "R$ " + (Math.round(n * 100) / 100).toFixed(2).replace(".", ",");

async function produtoDeInteresse(db: Db, lead: Lead): Promise<Produto | null> {
  const termo = (lead.produto_interesse ?? "").trim();
  if (!termo) return null;
  const { data } = await db.rpc("buscar_produtos", { p_termo: termo, p_limite: 1 });
  const p = (data as Produto[] | null)?.[0];
  return p ?? null;
}

async function alternativaMaisBarata(db: Db, produto: Produto): Promise<Produto | null> {
  if (!produto.categoria) return null;
  const { data } = await db.from("produtos").select("*").eq("ativo", true).eq("categoria", produto.categoria).gt("estoque", 0).lt("preco", produto.preco).neq("id", produto.id).order("preco", { ascending: false }).limit(1);
  return ((data ?? []) as Produto[])[0] ?? null;
}

function linhasDoProduto(p: Produto, rotulo: string): string[] {
  const pix = p.preco_pix != null ? ` · no PIX ${reais(Number(p.preco_pix))}` : "";
  return [`${rotulo}: ${p.nome} (${p.sku}) · ${reais(Number(p.preco))}${pix} · estoque ${p.estoque} · envio em até ${p.prazo_envio_dias} dia(s) útil(eis)`];
}

async function linhasDasCondicoes(db: Db, preco: number | null): Promise<string[]> {
  const { data } = await db.from("condicoes_pagamento").select("nome, descricao, parcelas_max, juros_mensal_pct, desconto_pct, valor_minimo").eq("tipo", "pagamento").eq("ativo", true).order("nome");
  const linhas: string[] = [];
  for (const c of (data ?? []) as CondicaoPagamento[]) {
    if (preco != null && Number(c.valor_minimo ?? 0) > preco) continue;
    let calculo = "";
    if (preco != null) {
      const n = Math.max(1, Number(c.parcelas_max ?? 1));
      const j = Number(c.juros_mensal_pct ?? 0) / 100;
      const d = Number(c.desconto_pct ?? 0) / 100;
      if (n === 1 && d > 0) calculo = ` → ${reais(preco * (1 - d))} à vista (${c.desconto_pct}% de desconto)`;
      else if (n > 1 && j === 0) calculo = ` → até ${n}x de ${reais(preco / n)} sem juros`;
      else if (n > 1) calculo = ` → até ${n}x de ${reais(preco * j / (1 - Math.pow(1 + j, -n)))} (juros ${c.juros_mensal_pct}% a.m.)`;
      else calculo = ` → ${reais(preco)} à vista`;
    }
    linhas.push(`- ${c.nome}: ${c.descricao ?? ""}${calculo}`);
  }
  return linhas;
}

async function ultimasMensagens(db: Db, leadId: string): Promise<string[]> {
  const { data } = await db.from("mensagens").select("direcao, autor, conteudo, criado_em").eq("lead_id", leadId).order("criado_em", { ascending: false }).limit(MENSAGENS_DE_CONTEXTO);
  return ((data ?? []) as Array<{ direcao: string; autor: string; conteudo: string }>).reverse()
    .filter((m) => (m.conteudo ?? "").trim())
    .map((m) => `${m.direcao === "entrada" ? "Cliente" : "Você"}: ${truncar(m.conteudo.replace(/\s+/g, " "), 300)}`);
}

async function escreverPasso(db: Db, cfg: Configuracoes, lead: Lead, item: SequenciaComPassos, passo: Passo, pedidoAberto: PedidoAberto | null): Promise<string> {
  const persona = (cfg.persona_agente ?? "").trim() || `Você é a assistente de vendas da ${cfg.nome_loja} e atende pelo WhatsApp.`;
  const system = [
    persona,
    "",
    `Você está retomando uma conversa parada. Objetivo desta mensagem: ${passo.objetivo}`,
    "Use o resumo e os dados reais abaixo; nunca invente preço, prazo, desconto ou condição que não esteja listado.",
    "Máximo 3 linhas. Deve parecer continuação natural da conversa, não campanha nem anúncio. Sem markdown, sem saudação formal, sem assinatura, no máximo um emoji.",
    "Responda somente com o texto da mensagem, sem aspas nem comentários.",
  ].join("\n");

  const produto = await produtoDeInteresse(db, lead);
  const ctx: string[] = [
    `Agora: ${agoraSaoPaulo(cfg.fuso)}`,
    `Cliente: ${lead.nome ?? lead.nome_whatsapp ?? "sem nome"}${lead.cidade ? " · " + lead.cidade : ""}`,
    `Produto de interesse (ficha): ${lead.produto_interesse ?? "não informado"}`,
    `Objeção registrada: ${lead.objecao ?? "nenhuma"} · sentimento: ${lead.sentimento ?? "?"}`,
    `Resumo da conversa: ${lead.resumo_ia ?? "sem resumo"}`,
  ];
  if (produto) ctx.push(...linhasDoProduto(produto, "Produto no catálogo"));

  if (item.seq.gatilho === "objecao_preco") {
    ctx.push("Condições de pagamento reais da loja:", ...(await linhasDasCondicoes(db, produto ? Number(produto.preco) : null)));
    if (passo.ordem === 2 && produto) {
      const alt = await alternativaMaisBarata(db, produto);
      ctx.push(...(alt ? linhasDoProduto(alt, "Alternativa mais barata na mesma categoria") : ["Não há alternativa mais barata na mesma categoria em estoque; não ofereça outra."]));
    }
  }
  if (item.seq.gatilho === "link_nao_pago" && pedidoAberto) {
    const { data: pag } = await db.from("pagamentos").select("link, criado_em").eq("pedido_id", pedidoAberto.id).eq("status", "pendente").order("criado_em", { ascending: false }).limit(1).maybeSingle();
    const link = (pag as { link: string | null } | null)?.link;
    ctx.push(`Pedido em aberto: #${pedidoAberto.numero} · total ${reais(Number(pedidoAberto.total))} · criado em ${pedidoAberto.criado_em.slice(0, 16).replace("T", " ")}${link ? " · link de pagamento: " + link : " · sem link gerado"}`);
  }
  const historico = await ultimasMensagens(db, lead.id);
  if (historico.length) ctx.push("", "Últimas mensagens:", ...historico);

  const mensagens: MensagemIA[] = [
    { role: "system", content: system },
    { role: "user", content: ctx.join("\n") + "\n\nEscreva a mensagem." },
  ];
  const r = await chat(db, { modelo: cfg.modelo_ia, mensagens, temperatura: 0.5, maxTokens: 220 });
  const texto = limparParaWhatsApp((r.conteudo ?? "").trim().replace(/^["“”']+|["“”']+$/g, ""), 3);
  if (!texto) throw new Error("modelo devolveu texto vazio");
  return texto;
}
