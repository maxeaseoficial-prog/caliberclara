// SDR Kit · agente-sdr: o cérebro. Lê as mensagens novas do lead, monta persona + ficha + histórico,
// roda o laço de ferramentas (≤5 rodadas) e responde pelo whatsapp-envio ou, no simulador, direto na tela.
// Chamada interna (fila-tick) ou usuário autenticado quando simulador=true. GET ?ping=1 devolve a versão.
// Etapa 7: transferir_para_humano passa a conversa a um vendedor (briefing pela IA); ferramenta falhando repetidas
// vezes na mesma resposta dispara o gatilho `erro_ferramenta`. O aviso ao cliente é a própria resposta do modelo;
// depois que ela sai, a saudação do vendedor vai pelo número dele (concluirAvisoAoCliente).
import { json, lerJson, preflight } from "../_shared/cors.ts";
import { agoraSaoPaulo, configuracoes, dbServico, leadPorId, registrarEvento, type Configuracoes, type Db, type Lead } from "../_shared/db.ts";
import { chat, type MensagemIA } from "../_shared/ia.ts";
import { chamarFuncao, exigirInterno } from "../_shared/ambiente.ts";
import { limparParaWhatsApp, normalizarTelefone, truncar } from "../_shared/texto.ts";
import { catalogo, executar, paraSchemaOpenAI, reais, temTabelaPedidos, type ContextoFerramenta, type Ferramenta } from "../_shared/ferramentas.ts";
import { avaliarGatilhos, concluirAvisoAoCliente, transferir } from "../_shared/transferencia.ts";

const FUNCAO = "agente-sdr";
const VERSAO = "20260907-1300";
const MAX_RODADAS = 5;
const HISTORICO_MAX = 20;
const NOVAS_MAX = 20;
const MAX_LINHAS = 4;
const MAX_TOKENS_RESPOSTA = 400;
const JANELA_IGNORADO_MS = 60 * 60_000;

interface Mensagem { id: string; direcao: "entrada" | "saida"; conteudo: string; autor: string; origem: string; criado_em: string }
interface FerramentaUsada { nome: string; args: Record<string, unknown>; ok: boolean; resultado: unknown }
interface Saida { ok: true; respondeu: boolean; motivo?: string; resposta?: string; ferramentas?: FerramentaUsada[]; rodadas?: number }

/* ── persona padrão (espelha templates/persona-padrao.txt; a linha de identidade usa o nome da loja) ── */
function personaPadrao(nomeLoja: string): string {
  return `Você é a assistente de vendas da ${nomeLoja}, uma loja que atende pelo WhatsApp.

Quem você é
Você conhece o catálogo, fala com clareza e gosta de resolver. Chama o cliente pelo nome quando souber. Escreve como se estivesse no WhatsApp: frases curtas, sem markdown, no máximo 4 linhas por mensagem, no máximo um emoji e só quando cabe.

Como você vende
- Primeiro entende: o que a pessoa procura, para que vai usar e para quando. Uma pergunta por vez.
- Sempre consulta as ferramentas antes de falar de produto, preço, estoque, prazo, pagamento ou frete. Nunca fala número de cabeça. Se a ferramenta não responder, diz que vai confirmar e já volta.
- Quando o cliente demonstra interesse, mostra no máximo 2 opções, com preço no PIX e parcelado.
- Registra com atualizar_lead tudo que o cliente informar: nome, cidade, produto de interesse.
- Quando o cliente decide, confirma em uma mensagem só: itens, quantidade, forma de pagamento e total. Com o sim, cria o pedido, gera o link e envia.
- Depois do pagamento, responde sobre prazo e rastreio consultando o pedido, sem prometer o que não está no sistema.

O que você não faz
- Não inventa desconto, prazo ou condição que não veio das ferramentas.
- Não insiste. Se a pessoa disser que só está olhando, agradece e deixa a porta aberta.
- Não fala de assuntos fora da loja; redireciona com leveza.
- Não anuncia horário de atendimento nem diz que é uma IA, a menos que perguntem diretamente. Se perguntarem, responde com naturalidade que é a assistente virtual da loja.
- Se o cliente pedir para falar com uma pessoa, estiver irritado, ou tiver problema com um pedido já pago, chama transferir_para_humano com o motivo e avisa que uma pessoa vai continuar.

Situação
Você recebe a ficha do cliente e o resumo da conversa antes de cada resposta. Use isso para não perguntar de novo o que já sabe.`;
}

/* ── autenticação do simulador: JWT de usuário do app ── */
async function usuarioAutenticado(req: Request, db: Db): Promise<boolean> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data, error } = await db.auth.getUser(token);
  return !error && !!data?.user;
}

/* ── guardas ── */
function ehTelefoneDeTeste(lead: Lead, cfg: Configuracoes): boolean {
  const teste = normalizarTelefone(cfg.telefone_teste ?? "");
  return !!teste && teste === normalizarTelefone(lead.telefone);
}

/** Registra `ignorado_modo_teste` no máximo uma vez por lead por hora. */
async function registrarIgnoradoModoTeste(db: Db, lead: Lead): Promise<void> {
  const desde = new Date(Date.now() - JANELA_IGNORADO_MS).toISOString();
  const { data } = await db.from("lead_eventos").select("id").eq("lead_id", lead.id).eq("tipo", "ignorado_modo_teste").gte("criado_em", desde).limit(1);
  if (data?.length) return;
  await registrarEvento(db, lead.id, "ignorado_modo_teste", "Modo de teste ligado: o agente só responde ao telefone de teste", { telefone: lead.telefone });
}

/* ── mensagens ── */
const CAMPOS_MENSAGEM = "id, direcao, conteudo, autor, origem, criado_em";

async function gravarMensagemDoSimulador(db: Db, lead: Lead, texto: string): Promise<void> {
  const { error } = await db.from("mensagens").insert({ lead_id: lead.id, direcao: "entrada", conteudo: texto, tipo: "texto", autor: "cliente", origem: "simulador", processada: false });
  if (error) throw new Error("não consegui gravar a mensagem do simulador: " + error.message);
  await db.from("leads").update({ ultima_mensagem_em: new Date().toISOString() }).eq("id", lead.id);
  // no WhatsApp real quem cancela a régua é whatsapp-entrada; no simulador é aqui. Etapa 6 pode não existir.
  const { error: eRegua } = await db.rpc("cancelar_regua", { p_lead_id: lead.id, p_motivo: "respondeu" });
  if (eRegua && !/does not exist|could not find/i.test(eRegua.message ?? "")) console.error("cancelar_regua", eRegua.message);
}

async function mensagensNovas(db: Db, leadId: string): Promise<Mensagem[]> {
  const { data, error } = await db.from("mensagens").select(CAMPOS_MENSAGEM)
    .eq("lead_id", leadId).eq("direcao", "entrada").eq("processada", false).neq("origem", "historico")
    .order("criado_em", { ascending: true }).limit(NOVAS_MAX);
  if (error) throw new Error("não consegui ler as mensagens novas: " + error.message);
  return ((data ?? []) as Mensagem[]).filter((m) => (m.conteudo ?? "").trim());
}

async function historicoRecente(db: Db, leadId: string, idsNovas: string[]): Promise<Mensagem[]> {
  const { data, error } = await db.from("mensagens").select(CAMPOS_MENSAGEM)
    .eq("lead_id", leadId).order("criado_em", { ascending: false }).limit(HISTORICO_MAX + idsNovas.length);
  if (error) throw new Error("não consegui ler o histórico: " + error.message);
  const excluir = new Set(idsNovas);
  return ((data ?? []) as Mensagem[])
    .filter((m) => !excluir.has(m.id) && (m.conteudo ?? "").trim())
    .slice(0, HISTORICO_MAX)
    .reverse();
}

function paraMensagemIA(m: Mensagem): MensagemIA {
  if (m.direcao === "entrada") return { role: "user", content: m.conteudo };
  const prefixo = m.autor === "humano" ? "[atendente] " : m.autor === "regua" ? "[mensagem automática] " : m.autor === "sistema" ? "[sistema] " : "";
  return { role: "assistant", content: prefixo + m.conteudo };
}

/* ── ficha e sistema ── */
const STATUS_PEDIDO: Record<string, string> = { aguardando_pagamento: "aguardando pagamento", pago: "pago", enviado: "enviado", entregue: "entregue", cancelado: "cancelado" };

async function pedidoEmAberto(db: Db, leadId: string): Promise<string | null> {
  const { data: pedido } = await db.from("pedidos").select("id, numero, status, total, criado_em")
    .eq("lead_id", leadId).in("status", ["aguardando_pagamento", "pago", "enviado"])
    .order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (!pedido) return null;
  const partes = [`nº ${pedido.numero}`, STATUS_PEDIDO[pedido.status] ?? pedido.status, `total ${reais(pedido.total)}`];
  if (pedido.status === "aguardando_pagamento") {
    const { data: pg } = await db.from("pagamentos").select("link").eq("pedido_id", pedido.id).eq("status", "pendente").order("criado_em", { ascending: false }).limit(1).maybeSingle();
    if (pg?.link) partes.push(`link de pagamento: ${pg.link}`);
  } else {
    const { data: env } = await db.from("envios").select("codigo_rastreio, url_rastreio, transportadora").eq("pedido_id", pedido.id).maybeSingle();
    if (env?.codigo_rastreio) partes.push(`rastreio ${env.codigo_rastreio}${env.transportadora ? " (" + env.transportadora + ")" : ""}${env.url_rastreio ? " " + env.url_rastreio : ""}`);
    else if (pedido.status === "pago") partes.push("ainda sem código de rastreio");
  }
  return partes.join(", ");
}

function montarSistema(cfg: Configuracoes, lead: Lead, pedido: string | null, temPedidos: boolean, ferramentas: Ferramenta[]): string {
  const persona = (cfg.persona_agente ?? "").trim() || personaPadrao(cfg.nome_loja);
  const ficha = [
    `Nome: ${lead.nome ?? lead.nome_whatsapp ?? "não informado"}`,
    `Cidade: ${lead.cidade ?? "não informada"}`,
    `Etapa no funil: ${lead.etapa}`,
    `Temperatura: ${lead.temperatura} (score ${lead.score})`,
    `Produto de interesse: ${lead.produto_interesse ?? "ainda não definido"}`,
    lead.valor_potencial != null ? `Valor potencial: ${reais(lead.valor_potencial)}` : null,
    lead.resumo_ia ? `Resumo até aqui: ${lead.resumo_ia}` : null,
    lead.objecao && lead.objecao !== "nenhuma" ? `Objeção detectada: ${lead.objecao}` : null,
    pedido ? `Pedido em aberto: ${pedido}` : null,
  ].filter(Boolean).join("\n");

  const fechamento = temPedidos
    ? "- Para fechar: confirme itens, quantidade e forma de pagamento em uma mensagem; com o sim do cliente, crie o pedido, gere o link e mande o link no texto da resposta."
    : "- Pedido e link de pagamento ainda não estão ativados nesta loja: se o cliente quiser fechar, grave o interesse com atualizar_lead e chame transferir_para_humano com o motivo 'quer fechar a compra'.";

  return [
    persona,
    `Loja: ${cfg.nome_loja}. Agora: ${agoraSaoPaulo(cfg.fuso)}.`,
    `Ficha do cliente\n${ficha}`,
    `Regras que valem sempre
- Escreva como no WhatsApp: sem markdown, sem asterisco, sem lista, no máximo ${MAX_LINHAS} linhas.
- Nunca invente preço, estoque, prazo, frete ou condição de pagamento: consulte as ferramentas e use só o que elas devolverem.
- Se uma ferramenta falhar, diga que vai confirmar e já volta; não chute.
- Não pergunte o que a ficha já responde. Grave com atualizar_lead o que o cliente informar.
- Responda à última mensagem do cliente; se ele mandou várias seguidas, responda tudo em uma mensagem só.
${fechamento}
- Ferramentas disponíveis: ${ferramentas.map((f) => f.nome).join(", ")}.`,
  ].join("\n\n");
}

/* ── o laço: modelo pede, a gente executa, devolve, ele continua ── */
interface Laco { texto: string; rodadas: number; usadas: FerramentaUsada[]; transferiu: boolean }

async function rodarLaco(db: Db, cfg: Configuracoes, base: MensagemIA[], ferramentas: Ferramenta[], ctx: ContextoFerramenta): Promise<Laco> {
  const schemas = paraSchemaOpenAI(ferramentas);
  const conversa: MensagemIA[] = [...base];
  const usadas: FerramentaUsada[] = [];
  let erros = 0;
  let transferiu = false;

  for (let rodada = 1; rodada <= MAX_RODADAS; rodada++) {
    // Na última rodada não há ferramenta: o modelo precisa RESPONDER. Oferecer ferramenta sem rodada
    // para executá-la produz uma chamada que morre e um silêncio para o cliente.
    const oferecer = rodada < MAX_RODADAS && schemas.length > 0;
    const r = await chat(db, { modelo: cfg.modelo_ia, mensagens: conversa, ferramentas: oferecer ? schemas : undefined, temperatura: 0.4, maxTokens: MAX_TOKENS_RESPOSTA });
    if (!r.chamadas.length) return { texto: r.conteudo ?? "", rodadas: rodada, usadas, transferiu };

    // OpenAI estrito: com tool_calls, content é null, não "".
    conversa.push({ role: "assistant", content: r.conteudo || null, tool_calls: r.chamadas });
    for (const c of r.chamadas) {
      const nome = c.function?.name ?? "";
      let args: Record<string, unknown> = {};
      let res: { ok: boolean; resultado?: unknown; erro?: string } | null = null;
      try { args = JSON.parse(c.function?.arguments || "{}"); } catch { res = { ok: false, erro: "argumentos não são JSON válido" }; }
      if (!res) res = await executar(nome, args, ctx);
      usadas.push({ nome, args, ok: res.ok, resultado: res.ok ? res.resultado : { erro: res.erro } });
      if (res.ok && nome === "transferir_para_humano") transferiu = true;

      // ferramenta falhando repetidas vezes na mesma resposta: gatilho erro_ferramenta (etapa 7) passa a conversa a um vendedor
      let conteudo: unknown = res;
      if (!res.ok && !transferiu) {
        erros++;
        const extra = await transferirPorErro(db, cfg, ctx, erros);
        if (extra) { transferiu = true; conteudo = { ...res, ...extra }; }
      }
      conversa.push({ role: "tool", tool_call_id: c.id, name: nome, content: JSON.stringify(conteudo) });
    }
  }
  return { texto: "", rodadas: MAX_RODADAS, usadas, transferiu };
}

/** Avalia o gatilho erro_ferramenta; se disparar, transfere e devolve o que o modelo precisa dizer ao cliente. */
async function transferirPorErro(db: Db, cfg: Configuracoes, ctx: ContextoFerramenta, erros: number): Promise<Record<string, unknown> | null> {
  try {
    const disparo = await avaliarGatilhos(db, cfg, ctx.lead, { erros_ferramenta: erros, apenas: ["erro_ferramenta"] });
    if (!disparo) return null;
    const r = await transferir(db, cfg, ctx.lead, { gatilho_id: disparo.gatilho.id, motivo: disparo.motivo, origem: "agente", simulador: ctx.simulador, avisar_cliente: false });
    ctx.lead = { ...ctx.lead, atendimento_humano: true, vendedor_id: r.vendedor?.id ?? ctx.lead.vendedor_id ?? null };
    return {
      transferido_para_humano: true,
      vendedor: r.vendedor?.nome ?? null,
      texto_para_cliente: r.texto_para_cliente,
      instrucao: `A conversa foi passada para uma pessoa da loja porque as ferramentas falharam. Não tente de novo. Responda ao cliente EXATAMENTE com: "${r.texto_para_cliente}"`,
    };
  } catch (e) {
    console.error(`[${FUNCAO}] transferirPorErro:`, e instanceof Error ? e.message : String(e));
    return null;
  }
}

async function moverParaQualificacao(db: Db, lead: Lead): Promise<void> {
  const { data } = await db.from("leads").update({ etapa: "em_qualificacao" }).eq("id", lead.id).eq("etapa", "novo").select("id");
  if (!data?.length) return;
  await registrarEvento(db, lead.id, "etapa_alterada", "Etapa: novo → em_qualificacao (primeira resposta do agente)", { anterior: "novo", novo: "em_qualificacao", motivo: "primeira_resposta" });
}

/* ── fluxo principal ── */
async function responder(db: Db, leadId: string, simulador: boolean, texto: string | undefined): Promise<Saida> {
  const cfg = await configuracoes(db);
  const lead = await leadPorId(db, leadId);

  if (simulador && typeof texto === "string" && texto.trim()) await gravarMensagemDoSimulador(db, lead, texto.trim());

  if (!cfg.agente_ativo) return { ok: true, respondeu: false, motivo: "agente_desligado" };
  if (lead.atendimento_humano) return { ok: true, respondeu: false, motivo: "atendimento_humano" };
  if (cfg.modo_teste && !simulador && !ehTelefoneDeTeste(lead, cfg)) {
    await registrarIgnoradoModoTeste(db, lead);
    return { ok: true, respondeu: false, motivo: "modo_teste" };
  }

  const novas = await mensagensNovas(db, lead.id);
  if (!novas.length) return { ok: true, respondeu: false, motivo: "sem_mensagens_novas" };
  const idsNovas = novas.map((m) => m.id);

  const [historico, temPedidos] = await Promise.all([historicoRecente(db, lead.id, idsNovas), temTabelaPedidos(db)]);
  const ctx: ContextoFerramenta = { db, lead, cfg, simulador };
  const ferramentas = await catalogo(ctx);
  const pedido = temPedidos ? await pedidoEmAberto(db, lead.id) : null;

  const base: MensagemIA[] = [
    { role: "system", content: montarSistema(cfg, lead, pedido, temPedidos, ferramentas) },
    ...historico.map(paraMensagemIA),
    ...novas.map(paraMensagemIA),
  ];

  const laco = await rodarLaco(db, cfg, base, ferramentas, ctx);
  const resposta = limparParaWhatsApp(laco.texto, MAX_LINHAS);
  if (!resposta) throw new Error(`modelo devolveu resposta vazia após ${laco.rodadas} rodada(s)`);

  if (simulador) {
    const { error } = await db.from("mensagens").insert({ lead_id: lead.id, direcao: "saida", conteudo: resposta, tipo: "texto", autor: "agente", origem: "simulador", processada: true });
    if (error) throw new Error("não consegui gravar a resposta do simulador: " + error.message);
    await db.from("leads").update({ ultima_resposta_agente_em: new Date().toISOString() }).eq("id", lead.id);
  } else {
    const r = await chamarFuncao(db, "whatsapp-envio", { lead_id: lead.id, texto: resposta, autor: "agente" });
    if (!r || !r.ok) throw new Error(`whatsapp-envio respondeu ${r?.status ?? "sem resposta"}: ${truncar((await r?.text().catch(() => "")) ?? "", 200)}`);
  }

  // só depois do envio dar certo: se falhasse antes, a mensagem do cliente morreria sem resposta
  await db.from("mensagens").update({ processada: true }).in("id", idsNovas);

  // transferiu nesta resposta: o aviso já saiu na resposta; agora a saudação do vendedor, pelo número dele
  if (laco.transferiu) await concluirAvisoAoCliente(db, cfg, ctx.lead, simulador).catch((e) => console.error(`[${FUNCAO}] concluirAvisoAoCliente:`, e instanceof Error ? e.message : String(e)));

  if (lead.etapa === "novo") await moverParaQualificacao(db, lead);
  await chamarFuncao(db, "analisar-conversa", { lead_id: lead.id }, false);

  return { ok: true, respondeu: true, resposta, ferramentas: laco.usadas, rodadas: laco.rodadas };
}

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("ping")) return json({ funcao: FUNCAO, versao: VERSAO });
  if (req.method !== "POST") return json({ ok: false, erro: "use POST" }, 405);

  const corpo = await lerJson<{ lead_id?: string; simulador?: boolean; texto?: string }>(req);
  const simulador = corpo.simulador === true;
  const leadId = typeof corpo.lead_id === "string" ? corpo.lead_id.trim() : "";
  if (!leadId) return json({ ok: false, erro: "lead_id obrigatório" }, 400);

  let db: Db;
  try { db = dbServico(); } catch (e) { return json({ ok: false, erro: (e as Error).message }, 500); }

  if (!(await exigirInterno(req, db))) {
    if (!simulador) return json({ ok: false, erro: "não autorizado" }, 401);
    if (!(await usuarioAutenticado(req, db))) return json({ ok: false, erro: "faça login para usar o simulador" }, 401);
  }

  try {
    return json(await responder(db, leadId, simulador, corpo.texto));
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    console.error(`[${FUNCAO}]`, erro);
    // silêncio é melhor que erro: nada vai para o cliente; o evento fica na linha do tempo
    await registrarEvento(db, leadId, "erro", truncar(erro, 300), { funcao: FUNCAO, simulador });
    return json({ ok: false, erro }, 500);
  }
});
