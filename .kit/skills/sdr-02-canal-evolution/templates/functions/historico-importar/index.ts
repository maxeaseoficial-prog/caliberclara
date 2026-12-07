// historico-importar · interna, disparada uma vez quando o WhatsApp conecta. Lista as conversas individuais da
// instância com movimento nas últimas 24 h, busca as últimas 50 mensagens de cada uma, cria os leads que faltam e grava
// tudo em `mensagens` com origem=historico (sem acordar o agente). No fim marca historico_importado na instância.
import { json, lerJson, mensagemDeErro, ping, preflight } from "../_shared/cors.ts";
import { dbServico, leadPorTelefone, registrarEvento, type Db } from "../_shared/db.ts";
import { exigirInterno } from "../_shared/ambiente.ts";
import { Evolution, jidReal, listaEvolution, normalizarMensagemEvolution, tempoDaMensagem } from "../_shared/evolution.ts";
import { normalizarTelefone } from "../_shared/texto.ts";

const FUNCAO = "historico-importar";
const VERSAO = "2026-09-07-1";
const JANELA_MS = 24 * 60 * 60 * 1000;
const MENSAGENS_POR_CONVERSA = 50;
const ORCAMENTO_MS = 110_000; // a função é cortada perto de 150 s; para antes e marca o que conseguiu

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const pg = ping(req, FUNCAO, VERSAO); if (pg) return pg;

  const db = dbServico();
  try {
    if (!(await exigirInterno(req, db))) return json({ ok: false, erro: "chamada interna apenas" }, 401);
    const corpo = await lerJson<{ instancia?: string; forcar?: boolean }>(req);

    const inst = await instancia(db, corpo.instancia);
    if (!inst) return json({ ok: false, erro: "nenhuma instância conectada" }, 404);
    if (inst.historico_importado && !corpo.forcar) return json({ ok: true, ja_importado: true, conversas: inst.historico_conversas });

    const r = await importar(db, inst.nome);
    await db.from("whatsapp_instancias").update({ historico_importado: true, historico_conversas: r.conversas }).eq("id", inst.id);
    await registrarEvento(db, null, "historico_importado", `Histórico importado: ${r.conversas} conversas, ${r.mensagens} mensagens`, { ...r, instancia: inst.nome });
    return json({ ok: true, ...r });
  } catch (e) {
    const erro = mensagemDeErro(e);
    console.error(`[${FUNCAO}]`, erro);
    await registrarEvento(db, null, "erro", `Importação de histórico: ${erro}`, { funcao: FUNCAO }).catch(() => {});
    return json({ ok: false, erro }, 500);
  }
});

interface Instancia { id: string; nome: string; status: string; historico_importado: boolean; historico_conversas: number }

async function instancia(db: Db, nome?: string): Promise<Instancia | null> {
  let q = db.from("whatsapp_instancias").select("id, nome, status, historico_importado, historico_conversas");
  q = nome ? q.eq("nome", nome) : q.eq("status", "conectado");
  const { data } = await q.order("criado_em", { ascending: false }).limit(1).maybeSingle();
  return (data as Instancia | null) ?? null;
}

interface Resultado { conversas: number; mensagens: number; leads_criados: number; candidatas: number; truncado: boolean }

async function importar(db: Db, nome: string): Promise<Resultado> {
  const inicio = Date.now();
  const corte = Date.now() - JANELA_MS;
  const ev = await Evolution.doCofre(db);

  const chats = listaEvolution(await ev.listarChats(nome))
    .map((c) => ({ c, jid: String(c.remoteJid ?? c.id ?? ""), quando: tempoDoChat(c) }))
    .filter((x) => x.jid.endsWith("@s.whatsapp.net") && normalizarTelefone(x.jid) && x.quando >= corte)
    .sort((a, b) => b.quando - a.quando);

  const r: Resultado = { conversas: 0, mensagens: 0, leads_criados: 0, candidatas: chats.length, truncado: false };
  console.log(`[${FUNCAO}] ${nome}: ${chats.length} conversas com movimento nas últimas 24 h`);

  for (const { c, jid } of chats) {
    if (Date.now() - inicio > ORCAMENTO_MS) { r.truncado = true; break; }
    try {
      const x = await importarConversa(db, ev, nome, jid, c, corte);
      if (x.mensagens > 0 || x.leadNovo) r.conversas++;
      r.mensagens += x.mensagens;
      if (x.leadNovo) r.leads_criados++;
    } catch (e) {
      console.error(`[${FUNCAO}] conversa ${jid}:`, mensagemDeErro(e));
    }
  }
  return r;
}

/** findChats traz `lastMessage.messageTimestamp` (segundos) nas versões novas e `updatedAt` (ISO) nas antigas. */
function tempoDoChat(c: Record<string, any>): number {
  const ultima = c.lastMessage;
  if (ultima?.messageTimestamp) return tempoDaMensagem(ultima).getTime();
  const iso = Date.parse(c.updatedAt ?? c.lastMessageTimestamp ?? "");
  if (Number.isFinite(iso)) return iso;
  const seg = Number(c.conversationTimestamp ?? c.t ?? 0);
  return seg > 0 ? seg * 1000 : 0;
}

async function importarConversa(db: Db, ev: Evolution, nome: string, jid: string, chat: Record<string, any>, corte: number): Promise<{ mensagens: number; leadNovo: boolean }> {
  const brutas = listaEvolution(await ev.buscarMensagens(nome, jid, MENSAGENS_POR_CONVERSA));
  const recentes = brutas
    .filter((m) => m?.key?.id && m.message && tempoDaMensagem(m).getTime() >= corte)
    .filter((m) => normalizarTelefone(jidReal(m)) === normalizarTelefone(jid));
  if (!recentes.length) return { mensagens: 0, leadNovo: false };

  const telefone = normalizarTelefone(jid)!;
  const nomeCliente = nomeUtil(chat.pushName ?? chat.name) ?? nomeUtil(recentes.find((m) => !m.key?.fromMe && m.pushName)?.pushName);
  const { lead, novo } = await leadPorTelefone(db, telefone, nomeCliente ? { nome: nomeCliente, nome_whatsapp: nomeCliente } : {});

  const linhas = recentes.flatMap((m) => {
    const norm = normalizarMensagemEvolution(m.message);
    if (!norm) return [];
    const fromMe = Boolean(m.key?.fromMe);
    return [{
      lead_id: lead.id,
      direcao: fromMe ? "saida" : "entrada",
      conteudo: norm.legenda ? `${norm.texto} ${norm.legenda}`.trim() : norm.texto,
      tipo: norm.tipo,
      midia_mime: norm.temMidia ? norm.mime ?? null : null,
      whatsapp_id: String(m.key.id),
      autor: fromMe ? "humano" : "cliente",
      origem: "historico",
      processada: true,
      criado_em: tempoDaMensagem(m).toISOString(),
    }];
  });
  if (!linhas.length) return { mensagens: 0, leadNovo: novo };

  // dedupe por whatsapp_id: o índice único é parcial, então ON CONFLICT não serve; filtra antes
  const { data: jaTem } = await db.from("mensagens").select("whatsapp_id").in("whatsapp_id", linhas.map((l) => l.whatsapp_id));
  const conhecidas = new Set((jaTem ?? []).map((x) => x.whatsapp_id as string));
  const novas = linhas.filter((l) => !conhecidas.has(l.whatsapp_id));
  let gravadas = 0;
  if (novas.length) {
    const { data, error } = await db.from("mensagens").insert(novas).select("id");
    if (error) {
      // corrida com o webhook: grava uma a uma ignorando duplicadas
      for (const l of novas) {
        const { error: e1 } = await db.from("mensagens").insert(l);
        if (!e1) gravadas++; else if (e1.code !== "23505") throw new Error(e1.message);
      }
    } else gravadas = data?.length ?? 0;
  }

  // ficha do lead: última mensagem do cliente, nome e foto quando o chat já traz
  const ultimaEntrada = linhas.filter((l) => l.direcao === "entrada").map((l) => l.criado_em).sort().pop();
  const mudanca: Record<string, unknown> = {};
  if (ultimaEntrada && (!lead.ultima_mensagem_em || new Date(lead.ultima_mensagem_em) < new Date(ultimaEntrada))) mudanca.ultima_mensagem_em = ultimaEntrada;
  if (nomeCliente && !novo && nomeCliente !== lead.nome_whatsapp) { mudanca.nome_whatsapp = nomeCliente; if (!lead.nome) mudanca.nome = nomeCliente; }
  if (chat.profilePicUrl && !lead.avatar_url) { mudanca.avatar_url = chat.profilePicUrl; mudanca.avatar_atualizado_em = new Date().toISOString(); }
  if (Object.keys(mudanca).length) await db.from("leads").update(mudanca).eq("id", lead.id);

  return { mensagens: gravadas, leadNovo: novo };
}

function nomeUtil(n: unknown): string | null {
  const s = String(n ?? "").trim();
  if (!s || /^[\d+\s()-]+$/.test(s) || s === "Você" || s === "Eu") return null;
  return s.slice(0, 120);
}
