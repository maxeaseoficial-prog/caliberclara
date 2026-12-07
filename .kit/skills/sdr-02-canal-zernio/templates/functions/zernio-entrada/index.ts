// zernio-entrada · webhook público da Zernio (WhatsApp oficial pela Meta Cloud API). verify_jwt=false, protegido por ?token=
// e, quando o webhook foi registrado com segredo, pela assinatura X-Zernio-Signature (HMAC-SHA256 hex do corpo bruto).
// Grava cada mensagem em `mensagens` no formato único do kit (o mesmo do whatsapp-entrada, com origem='zernio'), cria o lead
// pelo telefone, pede à midia-processar que transforme áudio/imagem em texto e agenda o agente pela fila. Responde 200 rápido.
// GET ?instalar=1&token=... registra (ou reativa) o webhook na Zernio apontando para esta função e guarda o segredo no cofre.
import { emSegundoPlano, json, mensagemDeErro, ping, preflight } from "../_shared/cors.ts";
import { dbServico, leadPorTelefone, registrarEvento, type Db, type Lead } from "../_shared/db.ts";
import { chamarFuncao, tokenInterno } from "../_shared/ambiente.ts";
import { chave } from "../_shared/cofre.ts";
import { contemOptOut, normalizarTelefone } from "../_shared/texto.ts";
import {
  EVENTOS_WEBHOOK_ZERNIO, Zernio, assinaturaValida, extrairReferral, gerarSegredoWebhook, normalizarMensagemZernio,
  remetenteZernio, type ReferralZernio,
} from "../_shared/zernio.ts";

const FUNCAO = "zernio-entrada";
const VERSAO = "2026-09-07-1";
const NOME_WEBHOOK = "SDR Kit";
const HISTORICO_APOS_MS = 24 * 60 * 60 * 1000; // mensagem com mais de 24 h (espelho da coexistência) não acorda o agente

// deno-lint-ignore no-explicit-any
type Payload = Record<string, any>;

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const pg = ping(req, FUNCAO, VERSAO); if (pg) return pg;

  const db = dbServico();
  const url = new URL(req.url);
  try {
    const token = url.searchParams.get("token") ?? "";
    if (!token || token !== (await tokenInterno(db))) return json({ ok: false, erro: "token inválido" }, 403);

    // instalação do webhook na Zernio: chamada pela skill, uma vez, depois que a chave está no cofre
    if (req.method === "GET" && url.searchParams.get("instalar") === "1") {
      try { return json(await instalarWebhook(db, token)); }
      catch (e) { const erro = mensagemDeErro(e); console.error(`[${FUNCAO}] instalar:`, erro); return json({ ok: false, funcao: FUNCAO, versao: VERSAO, erro }, 502); }
    }
    if (req.method !== "POST") return json({ ok: false, erro: "método não permitido" }, 405);

    // assinatura: só quando o segredo existe no cofre (webhook registrado por ?instalar=1). Sem segredo, vale o token.
    const bruto = await req.text();
    const segredo = await chave(db, "zernio", "webhook_secret");
    if (segredo) {
      const cabecalho = req.headers.get("x-zernio-signature") ?? req.headers.get("x-late-signature");
      if (!(await assinaturaValida(bruto, cabecalho, segredo))) return json({ ok: false, erro: "assinatura inválida" }, 403);
    }

    let payload: Payload;
    try { payload = JSON.parse(bruto); } catch { return json({ ok: false, erro: "JSON inválido" }, 400); }
    const evento = String(payload.event ?? "");
    if (!evento) return json({ ok: true, ignorado: "sem evento" });

    // 2xx em até 5 s ou a Zernio reenvia (7 tentativas em 51 h) e desliga o webhook por falhas seguidas
    await emSegundoPlano(() => tratar(db, evento, payload), FUNCAO);
    return json({ ok: true, evento });
  } catch (e) {
    // webhook de terceiro: erro é registrado e a resposta é 200 para a Zernio não reenviar em laço
    const erro = mensagemDeErro(e);
    console.error(`[${FUNCAO}]`, erro);
    await registrarEvento(db, null, "erro", `Webhook Zernio: ${erro}`, { funcao: FUNCAO }).catch(() => {});
    return json({ ok: true, erro });
  }
});

// ---------------------------------------------------------------------------
// eventos
// ---------------------------------------------------------------------------

async function tratar(db: Db, evento: string, p: Payload): Promise<void> {
  switch (evento) {
    case "message.received": return await mensagem(db, p);

    case "conversation.started": {
      // chega antes da primeira mensagem; já deixa o id da conversa no lead, se ele existir
      const c = p.conversation ?? {};
      const tel = normalizarTelefone(String(c.participantId ?? ""));
      if (tel && c.id) await db.from("leads").update({ zernio_conversation_id: String(c.id) }).eq("telefone", tel);
      return;
    }

    case "message.failed": {
      const m = p.message ?? {};
      const err = p.error ?? {};
      const { data: msg } = await db.from("mensagens").select("lead_id").eq("whatsapp_id", String(m.platformMessageId ?? m.id ?? "")).maybeSingle();
      await registrarEvento(db, (msg?.lead_id as string | undefined) ?? null, "erro", `WhatsApp não entregou a mensagem: ${err.title ?? err.message ?? "sem detalhe"}`, {
        funcao: FUNCAO, codigo: err.code ?? null, whatsapp_id: m.platformMessageId ?? null, texto: m.text ?? null,
      });
      return;
    }

    case "whatsapp.template.status_updated": {
      // forma do payload não está na doc consultada: leitura defensiva. APPROVED na Meta vira aprovado aqui.
      const t = p.template ?? p.data ?? p;
      const nome = t.name ?? t.templateName ?? null;
      const idioma = t.language ?? t.templateLanguage ?? null;
      const status = String(t.status ?? t.newStatus ?? p.status ?? "").toUpperCase();
      if (!nome || !status) return;
      let q = db.from("zernio_templates").update({ aprovado: status === "APPROVED", ...(t.id ?? t.templateId ? { meta_id: String(t.id ?? t.templateId) } : {}) }).eq("nome", String(nome));
      if (idioma) q = q.eq("idioma", String(idioma));
      await q;
      await registrarEvento(db, null, "template_status", `Template ${nome} agora está ${status} na Meta`, { nome, idioma, status });
      return;
    }

    case "account.disconnected":
      await registrarEvento(db, null, "canal_desconectado", "A Zernio avisou que o número do WhatsApp foi desconectado. Reconecte em zernio.com › Accounts.", { conta: p.account ?? p.accountId ?? null });
      return;

    case "message.sent": case "message.delivered": case "message.read": case "reaction.received": case "webhook.test":
      return; // sem decisão a tomar (mensagens não tem coluna de status; reação não vira mensagem)

    default:
      console.log(`[${FUNCAO}] evento sem tratamento: ${evento}`);
      await registrarEvento(db, null, "zernio_evento", `Evento ${evento} recebido da Zernio`, { evento, evento_id: p.id ?? null });
  }
}

// ---------------------------------------------------------------------------
// mensagens
// ---------------------------------------------------------------------------

async function mensagem(db: Db, p: Payload): Promise<void> {
  const m = p.message;
  if (!m) return;
  if (m.platform && m.platform !== "whatsapp") return;                 // Instagram/Messenger da mesma conta Zernio: não é deste kit
  if (m.direction && m.direction !== "incoming") return;                // eco do que nós enviamos: zernio-envio já gravou
  const conv = p.conversation ?? {};
  if (conv.isGroup === true || conv.type === "group") return;           // grupo (só existe em número Cloud API sem coexistência)

  const rem = remetenteZernio(p);
  const telefone = normalizarTelefone(rem.telefone ?? "");
  if (!telefone) return;

  const norm = normalizarMensagemZernio(m);
  if (!norm) return;
  const quando = tempoDaMensagem(m.sentAt ?? m.createdAt ?? p.timestamp);
  const historico = Date.now() - quando.getTime() > HISTORICO_APOS_MS;
  const conteudo = norm.legenda ? `${norm.texto} ${norm.legenda}`.trim() : norm.texto;
  const nome = nomeUtil(rem.nome);
  const referral = extrairReferral(p);

  const extras: Partial<Lead> = nome ? { nome, nome_whatsapp: nome } : {};
  if (referral) extras.origem = "anuncio";
  const { lead, novo } = await leadPorTelefone(db, telefone, extras);
  if (!novo && nome && (nome !== lead.nome_whatsapp || !lead.nome)) {
    await db.from("leads").update({ nome_whatsapp: nome, ...(lead.nome ? {} : { nome }) }).eq("id", lead.id);
  }

  const { data: gravada, error } = await db.from("mensagens").insert({
    lead_id: lead.id,
    direcao: "entrada",
    conteudo,
    tipo: norm.tipo,
    midia_mime: norm.temMidia ? norm.mime ?? null : null,
    whatsapp_id: String(m.platformMessageId ?? m.id ?? "") || null,
    autor: "cliente",
    origem: "zernio",
    // texto já está pronto para o agente; mídia fica pendente até a midia-processar terminar
    processada: !norm.temMidia || historico,
    criado_em: quando.toISOString(),
  }).select("id").single();

  if (error) {
    if (error.code === "23505") return; // whatsapp_id já gravado: reentrega da Zernio (at-least-once)
    throw new Error("gravar mensagem: " + error.message);
  }
  const mensagemId = gravada.id as string;

  if (norm.temMidia && norm.urlAnexo && !historico) {
    // a URL exige o Bearer da Zernio e a Meta descarta a mídia em dias: a midia-processar baixa já (ramo url_anexo)
    await chamarFuncao(db, "midia-processar", {
      mensagem_id: mensagemId, canal: "zernio", url_anexo: norm.urlAnexo,
      tipo: norm.tipo, mime: norm.mime ?? null, legenda: norm.legenda ?? null, nome_arquivo: norm.nomeArquivo ?? null,
    }, false);
  }

  const conversationId = m.conversationId ? String(m.conversationId) : conv.id ? String(conv.id) : null;
  await depoisDaEntrada(db, lead, conteudo, norm.tipo, quando, historico, conversationId, referral);
}

async function depoisDaEntrada(db: Db, lead: Lead, texto: string, tipo: string, quando: Date, historico: boolean, conversationId: string | null, referral: ReferralZernio | null): Promise<void> {
  const mudancaLead: Record<string, unknown> = {};
  if (conversationId && conversationId !== lead.zernio_conversation_id) mudancaLead.zernio_conversation_id = conversationId;
  if (!historico || !lead.ultima_mensagem_em || new Date(lead.ultima_mensagem_em) < quando) mudancaLead.ultima_mensagem_em = quando.toISOString();

  if (!historico) {
    if (tipo === "texto" && contemOptOut(texto)) {
      // opt-out: cala régua e agente para esse lead. cancelar_regua só existe a partir da etapa 6.
      mudancaLead.nao_contatar = true;
      await db.rpc("cancelar_regua", { p_lead_id: lead.id, p_motivo: "opt-out" }).then(({ error }) => { if (error) console.log(`[${FUNCAO}] cancelar_regua indisponível:`, error.message); });
      await registrarEvento(db, lead.id, "opt_out", "Lead pediu para não receber mais mensagens", { texto: texto.slice(0, 200) });
    } else {
      // respondeu: inscrição ativa na régua é cancelada (tabela só existe a partir da etapa 6)
      const { data: inscricao, error } = await db.from("inscricoes_regua").select("id").eq("lead_id", lead.id).eq("status", "ativa").limit(1).maybeSingle();
      if (!error && inscricao) await db.rpc("cancelar_regua", { p_lead_id: lead.id, p_motivo: "respondeu" });
    }

    // clique em anúncio: um evento por clique (a conversa carrega o ctwa_clid para sempre; o lead não repete)
    if (referral) {
      const { data: ja } = await db.from("lead_eventos").select("id").eq("lead_id", lead.id).eq("tipo", "origem_anuncio").eq("dados->>ctwa_clid", referral.ctwa_clid).limit(1).maybeSingle();
      if (!ja) await registrarEvento(db, lead.id, "origem_anuncio", "Chegou por anúncio (clique para o WhatsApp)" + (referral.headline ? `: ${referral.headline}` : ""), { ...referral });
    }
  }

  if (Object.keys(mudancaLead).length) await db.from("leads").update(mudancaLead).eq("id", lead.id);

  // figurinha sozinha não acorda o agente; histórico nunca acorda
  if (historico || tipo === "figurinha") return;
  const { error } = await db.rpc("agendar_processamento", { p_lead_id: lead.id });
  if (error) throw new Error("agendar_processamento: " + error.message);
}

/** Nome que presta: não é número, não é "Você". */
function nomeUtil(n: unknown): string | null {
  const s = String(n ?? "").trim();
  if (!s || /^[\d+\s()-]+$/.test(s) || s === "Você" || s === "Eu") return null;
  return s.slice(0, 120);
}

function tempoDaMensagem(v: unknown): Date {
  const d = typeof v === "string" || typeof v === "number" ? new Date(v) : new Date();
  return isNaN(d.getTime()) ? new Date() : d;
}

// ---------------------------------------------------------------------------
// instalação do webhook na Zernio (GET ?instalar=1&token=...)
// ---------------------------------------------------------------------------

/**
 * Idempotente. Sem account_id no cofre: devolve as contas WhatsApp da chave para a skill perguntar (se houver uma só,
 * grava sozinho). Com conta: lista os webhooks, cria o do kit ou atualiza o existente (url, eventos, segredo, ativo),
 * e grava o segredo em zernio:webhook_secret. A chave nunca sai do banco.
 */
async function instalarWebhook(db: Db, token: string): Promise<Record<string, unknown>> {
  let z = await Zernio.soChave(db);
  if (!z.accountId) {
    const contas = await z.listarContasWhatsApp();
    if (contas.length !== 1) return { ok: false, funcao: FUNCAO, versao: VERSAO, motivo: "escolha_a_conta", contas };
    const { error } = await db.rpc("set_integracao_chave", { p_provedor: "zernio", p_campo: "account_id", p_valor: contas[0].id });
    if (error) throw new Error("não consegui gravar o account_id no cofre: " + error.message);
    z = z.comConta(contas[0].id);
  }
  const conta = await z.ping();
  const urlWebhook = `${Deno.env.get("SUPABASE_URL")}/functions/v1/zernio-entrada?token=${token}`;

  let segredo = await chave(db, "zernio", "webhook_secret");
  let segredoNovo = false;
  if (!segredo) {
    segredo = gerarSegredoWebhook();
    const { error } = await db.rpc("set_integracao_chave", { p_provedor: "zernio", p_campo: "webhook_secret", p_valor: segredo });
    if (error) throw new Error("não consegui gravar o segredo do webhook no cofre: " + error.message);
    segredoNovo = true;
  }

  const lista = await z.listarWebhooks();
  const existente = lista.find((w) => String(w.url ?? "").trim() === urlWebhook);
  let estado: string;
  let id: string;
  if (existente) {
    // PUT garante url, eventos e o segredo do cofre, e reativa se a Zernio desligou por falhas seguidas
    await z.atualizarWebhook(existente._id, { eventos: EVENTOS_WEBHOOK_ZERNIO, segredo, ativo: true, nome: NOME_WEBHOOK });
    estado = existente.isActive === false ? "reativado" : "atualizado";
    id = existente._id;
  } else {
    const criado = await z.criarWebhook({ nome: NOME_WEBHOOK, url: urlWebhook, eventos: EVENTOS_WEBHOOK_ZERNIO, segredo });
    const w = (criado.webhook ?? criado.data ?? criado) as Record<string, unknown>;
    id = String(w._id ?? w.id ?? "");
    estado = "criado";
  }
  const antigos = lista.filter((w) => w._id !== id && /zernio-entrada/.test(String(w.url ?? ""))).map((w) => ({ id: w._id, url: w.url, ativo: w.isActive }));

  await registrarEvento(db, null, "canal_configurado", `Webhook da Zernio ${estado} para a conta ${conta.usuario ?? conta.id}`, { webhook_id: id, estado, conta: conta.id });
  return { ok: true, funcao: FUNCAO, versao: VERSAO, webhook: estado, webhook_id: id, segredo_novo: segredoNovo, conta, eventos: EVENTOS_WEBHOOK_ZERNIO, webhooks_antigos_do_kit: antigos };
}
