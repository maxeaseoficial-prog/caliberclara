// whatsapp-entrada · webhook público da Evolution (verify_jwt=false, protegido por ?token=). Recebe QR, estado da
// conexão, agenda de contatos e mensagens; grava cada mensagem em `mensagens` no formato único do kit, cria o lead
// pelo telefone, pede à midia-processar que transforme áudio/imagem em texto e agenda o agente pela fila. Responde 200 rápido.
// Etapa 7: a instância do evento é resolvida pela linha de whatsapp_instancias. Se ela é de um VENDEDOR, a conversa é dele:
// o que ele manda vira `humano` (e assume a transferência aberta), o que o cliente manda fica com atendimento_humano e o
// agente NÃO é agendado. Na instância da loja, os gatilhos por texto (pediu uma pessoa, problema depois de pagar) são
// avaliados ANTES de agendar o agente; se um dispara, a conversa vai para um vendedor e o agente não roda.
import { emSegundoPlano, json, lerJson, mensagemDeErro, ping, preflight } from "../_shared/cors.ts";
import { configuracoes, dbServico, leadPorTelefone, registrarEvento, type Configuracoes, type Db, type Lead } from "../_shared/db.ts";
import { chamarFuncao, tokenInterno } from "../_shared/ambiente.ts";
import { Evolution, jidReal, listaEvolution, normalizarMensagemEvolution, tempoDaMensagem } from "../_shared/evolution.ts";
import { contemOptOut, normalizarTelefone } from "../_shared/texto.ts";
import { agenteAtendeLead, avaliarGatilhos, temTabelaTransferencias, transferenciaViva, transferir } from "../_shared/transferencia.ts";

const FUNCAO = "whatsapp-entrada";
const VERSAO = "20260907-1300";
const HISTORICO_APOS_MS = 24 * 60 * 60 * 1000;  // só mensagem com mais de 24 h vira histórico; o que chegou com o celular offline ainda é atendido
const AVATAR_VALIDO_MS = 7 * 24 * 60 * 60 * 1000;
const BASE64_MAX_CHARS = 6_000_000;             // ~4,5 MB: acima disso a midia-processar baixa pela API
const ASSUMIR_APOS_MS = 15_000;                 // a saudação automática sai do número do vendedor na hora da transferência; só o que vier depois conta como ele assumindo

interface Payload { event?: string; instance?: string; data?: unknown }
interface Contexto { instancia: string; historico: boolean; vendedorId: string | null }
interface LinhaInstancia { id: string; nome: string; status: string; historico_importado: boolean; conectado_em: string | null; vendedor_id?: string | null }

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const pg = ping(req, FUNCAO, VERSAO); if (pg) return pg;

  const db = dbServico();
  try {
    const token = new URL(req.url).searchParams.get("token") ?? "";
    if (!token || token !== (await tokenInterno(db))) return json({ ok: false, erro: "token inválido" }, 403);

    const payload = await lerJson<Payload>(req);
    const evento = String(payload.event ?? "").toLowerCase().replace(/_/g, ".");
    const instancia = String(payload.instance ?? "");
    if (!evento) return json({ ok: true, ignorado: "sem evento" });

    await emSegundoPlano(() => tratar(db, evento, instancia, payload.data), FUNCAO);
    return json({ ok: true, evento });
  } catch (e) {
    // webhook de terceiro: erro é registrado e a resposta é 200 para a Evolution não reenviar em laço
    const erro = mensagemDeErro(e);
    console.error(`[${FUNCAO}]`, erro);
    await registrarEvento(db, null, "erro", `Webhook WhatsApp: ${erro}`, { funcao: FUNCAO }).catch(() => {});
    return json({ ok: true, erro });
  }
});

async function tratar(db: Db, evento: string, instancia: string, data: unknown): Promise<void> {
  const d = (data ?? {}) as Record<string, any>;
  switch (evento) {
    case "qrcode.updated": return await qrAtualizado(db, instancia, d);
    case "connection.update": return await conexaoAtualizada(db, instancia, d);
    case "contacts.upsert":
    case "contacts.update": return await contatos(db, listaEvolution(Array.isArray(d) ? d : d.contacts ?? d));
    case "messages.upsert":
    case "send.message": return await mensagens(db, itensDeMensagem(d), instancia, false);
    case "messages.set": return await mensagens(db, itensDeMensagem(d), instancia, true);
    case "chats.set": case "chats.upsert": case "chats.update": case "messages.update":
    case "messages.delete": case "presence.update": case "application.startup": case "labels.edit": case "labels.association":
      return; // sem decisão a tomar
    default:
      console.log(`[${FUNCAO}] evento sem tratamento: ${evento}`);
  }
}

/** messages.upsert manda um objeto; messages.set manda array (ou {messages:[...]}). */
function itensDeMensagem(d: Record<string, any>): Array<Record<string, any>> {
  if (Array.isArray(d)) return d;
  if (Array.isArray(d.messages)) return d.messages;
  if (d.key) return [d];
  return listaEvolution(d);
}

/** Linha da instância pelo nome. `select *` para não depender da coluna vendedor_id (só existe a partir da 0008). */
async function instanciaPorNome(db: Db, nome: string): Promise<LinhaInstancia | null> {
  const { data } = await db.from("whatsapp_instancias").select("*").eq("nome", nome).maybeSingle();
  return (data as LinhaInstancia | null) ?? null;
}

// ---------------------------------------------------------------------------
// conexão
// ---------------------------------------------------------------------------

async function qrAtualizado(db: Db, instancia: string, d: Record<string, any>): Promise<void> {
  const qr = d.qrcode?.base64 ?? d.base64 ?? null;
  const codigo = d.qrcode?.pairingCode ?? d.pairingCode ?? null;
  if (!qr && !codigo) return;
  await db.from("whatsapp_instancias").update({
    status: "aguardando_leitura", qr_base64: qr, qr_atualizado_em: new Date().toISOString(),
    ...(codigo ? { codigo_pareamento: codigo } : {}), ultimo_evento_em: new Date().toISOString(),
  }).eq("nome", instancia);
}

async function conexaoAtualizada(db: Db, instancia: string, d: Record<string, any>): Promise<void> {
  const estado = String(d.state ?? d.connection ?? "");
  const status = estado === "open" ? "conectado" : estado === "connecting" ? "conectando" : "desconectado";
  const atual = await instanciaPorNome(db, instancia);
  if (!atual) { console.log(`[${FUNCAO}] connection.update de instância desconhecida: ${instancia}`); return; }

  const mudanca: Record<string, unknown> = { status, ultimo_evento_em: new Date().toISOString() };
  if (status === "conectado") {
    mudanca.qr_base64 = null; mudanca.codigo_pareamento = null;
    if (atual.status !== "conectado" || !atual.conectado_em) mudanca.conectado_em = new Date().toISOString();
    const numero = d.wuid ? normalizarTelefone(String(d.wuid)) : null;
    if (numero) mudanca.numero = numero;
    if (d.profileName) mudanca.nome_perfil = String(d.profileName);
  }
  await db.from("whatsapp_instancias").update(mudanca).eq("nome", instancia);
  console.log(`[${FUNCAO}] ${instancia}: ${estado} → ${status}`);

  // histórico só da loja: o WhatsApp do vendedor não vira leads em massa
  if (status === "conectado" && !atual.historico_importado && atual.status !== "conectado" && !atual.vendedor_id) {
    await chamarFuncao(db, "historico-importar", { instancia }, false);
  }
}

// ---------------------------------------------------------------------------
// contatos: só enriquece leads que já existem (agenda do celular não vira lead)
// ---------------------------------------------------------------------------

async function contatos(db: Db, itens: Array<Record<string, any>>): Promise<void> {
  const porTelefone = new Map<string, { nome: string | null; foto: string | null }>();
  for (const c of itens) {
    const tel = normalizarTelefone(String(c.remoteJid ?? c.id ?? ""));
    if (!tel) continue;
    const nome = nomeUtil(c.pushName ?? c.name ?? c.notify ?? c.verifiedName);
    const foto = (c.profilePicUrl ?? c.imgUrl ?? null) as string | null;
    if (nome || foto) porTelefone.set(tel, { nome, foto });
  }
  if (!porTelefone.size) return;
  const { data: leads } = await db.from("leads").select("id, telefone, nome, nome_whatsapp, avatar_url").in("telefone", [...porTelefone.keys()]);
  for (const l of leads ?? []) {
    const c = porTelefone.get(l.telefone as string)!;
    const mudanca: Record<string, unknown> = {};
    if (c.nome && c.nome !== l.nome_whatsapp) mudanca.nome_whatsapp = c.nome;
    if (c.nome && !l.nome) mudanca.nome = c.nome;
    if (c.foto && c.foto !== l.avatar_url) { mudanca.avatar_url = c.foto; mudanca.avatar_atualizado_em = new Date().toISOString(); }
    if (Object.keys(mudanca).length) await db.from("leads").update(mudanca).eq("id", l.id);
  }
}

/** Nome que presta: não é número, não é "Você". */
function nomeUtil(n: unknown): string | null {
  const s = String(n ?? "").trim();
  if (!s || /^[\d+\s()-]+$/.test(s) || s === "Você" || s === "Eu") return null;
  return s.slice(0, 120);
}

// ---------------------------------------------------------------------------
// mensagens
// ---------------------------------------------------------------------------

async function mensagens(db: Db, itens: Array<Record<string, any>>, instancia: string, historico: boolean): Promise<void> {
  const linha = await instanciaPorNome(db, instancia);
  const ctx: Contexto = { instancia, historico, vendedorId: linha?.vendedor_id ?? null };
  let ev: Evolution | null = null;
  const evolution = async () => { if (!ev) ev = await Evolution.doCofre(db); return ev; };
  let cfg: Configuracoes | null = null;
  const config = async () => { if (!cfg) cfg = await configuracoes(db); return cfg; };
  for (const m of itens) {
    try { await mensagem(db, m, ctx, evolution, config); }
    catch (e) { console.error(`[${FUNCAO}] mensagem ${m?.key?.id ?? "?"}:`, mensagemDeErro(e)); }
  }
}

async function mensagem(db: Db, m: Record<string, any>, ctx: Contexto, evolution: () => Promise<Evolution>, config: () => Promise<Configuracoes>): Promise<void> {
  const key = m?.key ?? {};
  if (!key.remoteJid || !key.id || !m.message) return;
  const telefone = normalizarTelefone(jidReal(m));
  if (!telefone) return; // grupo, broadcast, status, lid sem número real

  const norm = normalizarMensagemEvolution(m.message);
  if (!norm) return; // reação, protocolo, enquete
  const quando = tempoDaMensagem(m);
  const historico = ctx.historico || Date.now() - quando.getTime() > HISTORICO_APOS_MS;
  const origem = historico ? "historico" : "whatsapp";
  const conteudo = norm.legenda ? `${norm.texto} ${norm.legenda}`.trim() : norm.texto;
  const fromMe = Boolean(key.fromMe);
  const pushName = fromMe ? null : nomeUtil(m.pushName);

  const { lead, novo } = await leadPorTelefone(db, telefone, pushName ? { nome: pushName, nome_whatsapp: pushName } : {});
  if (!novo && pushName && (pushName !== lead.nome_whatsapp || !lead.nome)) {
    await db.from("leads").update({ nome_whatsapp: pushName, ...(lead.nome ? {} : { nome: pushName }) }).eq("id", lead.id);
  }

  const { data: gravada, error } = await db.from("mensagens").insert({
    lead_id: lead.id,
    direcao: fromMe ? "saida" : "entrada",
    conteudo,
    tipo: norm.tipo,
    midia_mime: norm.temMidia ? norm.mime ?? null : null,
    whatsapp_id: String(key.id),
    autor: fromMe ? "humano" : "cliente",
    origem,
    // texto já está pronto para o agente; mídia fica pendente até a midia-processar terminar
    processada: !norm.temMidia || historico,
    criado_em: quando.toISOString(),
  }).select("id").single();

  if (error) {
    // 23505 = whatsapp_id já gravado (whatsapp-envio gravou a do agente ou a saudação do vendedor, ou a Evolution reenviou)
    if (error.code === "23505") return;
    throw new Error("gravar mensagem: " + error.message);
  }
  const mensagemId = gravada.id as string;

  if (norm.temMidia && !historico) {
    const base64 = typeof m.message?.base64 === "string" ? m.message.base64 : typeof m.base64 === "string" ? m.base64 : null;
    await chamarFuncao(db, "midia-processar", {
      mensagem_id: mensagemId, instancia: ctx.instancia,
      key: { id: key.id, remoteJid: key.remoteJid, fromMe },
      tipo: norm.tipo, mime: norm.mime ?? null, legenda: norm.legenda ?? null, nome_arquivo: norm.nomeArquivo ?? null,
      base64: base64 && base64.length <= BASE64_MAX_CHARS ? base64 : null,
    }, false);
  }

  if (fromMe) {
    // resposta do atendente pelo celular: fica no histórico, não aciona o agente. Do número do vendedor, é ele assumindo.
    if (ctx.vendedorId && !historico) await vendedorAssumiu(db, lead, ctx.vendedorId, quando);
    return;
  }

  if (ctx.vendedorId) {
    // conversa no WhatsApp do vendedor: é dele, o agente fica fora
    await garantirVendedor(db, lead, ctx.vendedorId);
    await depoisDaEntrada(db, lead, conteudo, norm.tipo, quando, historico, ctx, evolution, config, false);
    return;
  }

  await depoisDaEntrada(db, lead, conteudo, norm.tipo, quando, historico, ctx, evolution, config, true);
}

async function depoisDaEntrada(db: Db, lead: Lead, texto: string, tipo: string, quando: Date, historico: boolean, ctx: Contexto, evolution: () => Promise<Evolution>, config: () => Promise<Configuracoes>, agendar: boolean): Promise<void> {
  const mudancaLead: Record<string, unknown> = {};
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

    // foto de perfil: busca se nunca teve ou se tem mais de 7 dias
    const velho = !lead.avatar_url || !lead.avatar_atualizado_em || Date.now() - new Date(lead.avatar_atualizado_em).getTime() > AVATAR_VALIDO_MS;
    if (velho) {
      try {
        const foto = await (await evolution()).fotoPerfil(ctx.instancia, lead.telefone);
        mudancaLead.avatar_atualizado_em = new Date().toISOString();
        if (foto) mudancaLead.avatar_url = foto;
      } catch (e) { console.log(`[${FUNCAO}] fotoPerfil`, mensagemDeErro(e)); }
    }
  }

  if (Object.keys(mudancaLead).length) await db.from("leads").update(mudancaLead).eq("id", lead.id);

  // figurinha sozinha não acorda o agente; histórico nunca acorda; conversa do vendedor nunca acorda
  if (!agendar || historico || tipo === "figurinha") return;
  if (mudancaLead.nao_contatar) return;

  // gatilhos por texto antes do agente: quem pede uma pessoa (ou reclama de pedido pago) não passa pela IA
  if (tipo === "texto" && !lead.atendimento_humano) {
    const cfg = await config();
    if (agenteAtendeLead(cfg, lead)) {
      const disparo = await avaliarGatilhos(db, cfg, lead, { texto_cliente: texto, apenas: ["pediu_humano", "problema_pos_venda"] });
      if (disparo) {
        await transferir(db, cfg, lead, { gatilho_id: disparo.gatilho.id, motivo: disparo.motivo, origem: "entrada", avisar_cliente: true });
        return;
      }
    }
  }
  if (lead.atendimento_humano) return; // com uma pessoa: o agente-sdr também recusaria, poupa a fila

  const { error } = await db.rpc("agendar_processamento", { p_lead_id: lead.id });
  if (error) throw new Error("agendar_processamento: " + error.message);
}

// ---------------------------------------------------------------------------
// instância do vendedor
// ---------------------------------------------------------------------------

/** Cliente escreveu no número do vendedor: o lead é dele e a atendente virtual fica fora. */
async function garantirVendedor(db: Db, lead: Lead, vendedorId: string): Promise<void> {
  if (lead.atendimento_humano && lead.vendedor_id === vendedorId) return;
  const { error } = await db.from("leads").update({ atendimento_humano: true, vendedor_id: vendedorId }).eq("id", lead.id);
  if (error) { console.warn(`[${FUNCAO}] garantirVendedor:`, error.message); return; }
  if (!lead.atendimento_humano) await registrarEvento(db, lead.id, "atendimento_vendedor", "Cliente escreveu direto no WhatsApp do vendedor; atendente virtual fora desta conversa", { vendedor_id: vendedorId });
  lead.atendimento_humano = true;
  lead.vendedor_id = vendedorId;
}

/** Vendedor respondeu pelo próprio número: transferência aberta vira assumida (fora a saudação automática do instante da transferência). */
async function vendedorAssumiu(db: Db, lead: Lead, vendedorId: string, quando: Date): Promise<void> {
  if (lead.vendedor_id !== vendedorId || !lead.atendimento_humano) await db.from("leads").update({ atendimento_humano: true, vendedor_id: vendedorId }).eq("id", lead.id);
  if (!(await temTabelaTransferencias(db))) return;
  const t = await transferenciaViva(db, lead.id);
  if (!t || t.status !== "aberta") return;
  if (quando.getTime() - new Date(t.criado_em).getTime() < ASSUMIR_APOS_MS) return;
  const { data } = await db.from("transferencias").update({ status: "assumida", assumida_em: quando.toISOString(), vendedor_id: t.vendedor_id ?? vendedorId }).eq("id", t.id).eq("status", "aberta").select("id");
  if (data?.length) await registrarEvento(db, lead.id, "transferencia_assumida", "Vendedor assumiu a conversa pelo próprio WhatsApp", { transferencia_id: t.id, vendedor_id: t.vendedor_id ?? vendedorId });
}
