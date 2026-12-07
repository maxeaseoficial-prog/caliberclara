// SDR Kit · transferencia-acao: ações da tela sobre a passagem de bastão. Usuário logado (ou chamada interna).
//   {acao:'transferir', lead_id, vendedor_id?, motivo}            → transferência manual (gatilho "Transferência manual")
//   {acao:'assumir', transferencia_id, vendedor_id?}               → status assumida (e troca o vendedor, se vier)
//   {acao:'devolver', transferencia_id}                            → devolver_para_ia: lead volta para a atendente virtual, sem dono
//   {acao:'encerrar', transferencia_id}                            → atendimento concluído: a atendente virtual volta a responder; o vendedor continua dono do lead
//   {acao:'reatribuir', transferencia_id, vendedor_id}             → troca o vendedor, volta a 'aberta' e reenvia o briefing ao novo
// Responde {ok, transferencia} com nomes de lead, vendedor e gatilho. GET ?ping=1 devolve a versão.
import { json, lerJson, mensagemDeErro, ping, preflight } from "../_shared/cors.ts";
import { configuracoes, dbServico, leadPorId, registrarEvento, type Db } from "../_shared/db.ts";
import { exigirInternoOuUsuario } from "../_shared/ambiente.ts";
import { truncar } from "../_shared/texto.ts";
import { enviarBriefingAoVendedor, leadEhSimulado, transferir, vendedorPorId, type Transferencia, type Vendedor } from "../_shared/transferencia.ts";

const FUNCAO = "transferencia-acao";
const VERSAO = "20260907-1300";

type Acao = "transferir" | "assumir" | "devolver" | "encerrar" | "reatribuir";
interface Corpo { acao?: Acao; lead_id?: string; transferencia_id?: string; vendedor_id?: string | null; motivo?: string }
interface TransferenciaDetalhada extends Transferencia { lead_nome: string | null; telefone: string; vendedor_nome: string | null; gatilho_nome: string | null }

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const pg = ping(req, FUNCAO, VERSAO); if (pg) return pg;
  if (req.method !== "POST") return json({ ok: false, erro: "use POST" }, 405);

  let db: Db;
  try { db = dbServico(); } catch (e) { return json({ ok: false, erro: (e as Error).message }, 500); }
  if (!(await exigirInternoOuUsuario(req, db))) return json({ ok: false, erro: "faça login para mexer nas transferências" }, 401);

  const corpo = await lerJson<Corpo>(req);
  try {
    const t = await executar(db, corpo);
    return json({ ok: true, transferencia: await detalhar(db, t) });
  } catch (e) {
    const erro = mensagemDeErro(e);
    console.error(`[${FUNCAO}]`, erro);
    // 200 com ok:false: o front (supabase.functions.invoke) esconde o corpo de respostas não-2xx
    return json({ ok: false, erro });
  }
});

async function executar(db: Db, c: Corpo): Promise<Transferencia> {
  switch (c.acao) {
    case "transferir": return await transferirManual(db, c);
    case "assumir": return await assumir(db, c);
    case "devolver": return await devolver(db, c);
    case "encerrar": return await encerrar(db, c);
    case "reatribuir": return await reatribuir(db, c);
    default: throw new Error("Informe a ação: transferir, assumir, devolver, encerrar ou reatribuir.");
  }
}

// ---------------------------------------------------------------------------
// ações
// ---------------------------------------------------------------------------

async function transferirManual(db: Db, c: Corpo): Promise<Transferencia> {
  const leadId = texto(c.lead_id);
  if (!leadId) throw new Error("lead_id obrigatório");
  const motivo = truncar(texto(c.motivo) || "Transferido pela tela", 200);
  const [cfg, lead] = await Promise.all([configuracoes(db), leadPorId(db, leadId)]);
  const vendedorId = texto(c.vendedor_id) || null;
  if (vendedorId && !(await vendedorPorId(db, vendedorId))) throw new Error("Vendedor não encontrado.");
  // lead do simulador: nada sai pelo WhatsApp (briefing fica no banco e na linha do tempo); use o lead do telefone de teste para provar o envio
  const simulador = await leadEhSimulado(db, lead.id);
  const r = await transferir(db, cfg, lead, { tipo: "manual", motivo, vendedor_id: vendedorId, origem: "manual", avisar_cliente: true, simulador });
  if (!r.transferencia) throw new Error("A etapa Equipe ainda não foi aplicada neste projeto (tabela transferencias ausente).");
  return r.transferencia;
}

async function assumir(db: Db, c: Corpo): Promise<Transferencia> {
  const t = await exigirTransferencia(db, c.transferencia_id);
  if (t.status !== "aberta" && t.status !== "assumida") throw new Error(`Esta transferência já está ${t.status}.`);
  const vendedorId = texto(c.vendedor_id) || t.vendedor_id;
  const vendedor = await vendedorPorId(db, vendedorId);
  const mudanca: Record<string, unknown> = { status: "assumida", assumida_em: t.assumida_em ?? agora() };
  if (vendedor) mudanca.vendedor_id = vendedor.id;
  const nova = await atualizar(db, t.id, mudanca);
  await db.from("leads").update({ atendimento_humano: true, ...(vendedor ? { vendedor_id: vendedor.id } : {}) }).eq("id", t.lead_id);
  await registrarEvento(db, t.lead_id, "transferencia_assumida", `${vendedor ? vendedor.nome : "Alguém da loja"} assumiu a conversa pela tela`, { transferencia_id: t.id, vendedor_id: vendedor?.id ?? null });
  return nova;
}

async function devolver(db: Db, c: Corpo): Promise<Transferencia> {
  const t = await exigirTransferencia(db, c.transferencia_id);
  if (t.status === "devolvida" || t.status === "encerrada") return t;
  const { error } = await db.rpc("devolver_para_ia", { p_lead_id: t.lead_id });
  if (error) throw new Error("devolver_para_ia: " + error.message);
  return await exigirTransferencia(db, t.id);
}

async function encerrar(db: Db, c: Corpo): Promise<Transferencia> {
  const t = await exigirTransferencia(db, c.transferencia_id);
  if (t.status === "devolvida" || t.status === "encerrada") return t;
  const nova = await atualizar(db, t.id, { status: "encerrada", encerrada_em: agora() });
  // atendimento concluído: a atendente virtual volta a responder no número da loja; o vendedor continua dono do lead
  await db.from("leads").update({ atendimento_humano: false }).eq("id", t.lead_id);
  await registrarEvento(db, t.lead_id, "transferencia_encerrada", "Atendimento humano encerrado; atendente virtual de volta", { transferencia_id: t.id, vendedor_id: t.vendedor_id });
  return nova;
}

async function reatribuir(db: Db, c: Corpo): Promise<Transferencia> {
  const t = await exigirTransferencia(db, c.transferencia_id);
  if (t.status !== "aberta" && t.status !== "assumida") throw new Error(`Esta transferência já está ${t.status}.`);
  const vendedorId = texto(c.vendedor_id);
  if (!vendedorId) throw new Error("vendedor_id obrigatório para reatribuir");
  const vendedor = await vendedorPorId(db, vendedorId);
  if (!vendedor) throw new Error("Vendedor não encontrado.");
  if (vendedor.id === t.vendedor_id) return t;

  const anterior = await vendedorPorId(db, t.vendedor_id);
  let nova = await atualizar(db, t.id, { vendedor_id: vendedor.id, status: "aberta", assumida_em: null, briefing_enviado_em: null });
  await db.from("leads").update({ atendimento_humano: true, vendedor_id: vendedor.id }).eq("id", t.lead_id);

  const briefingEnviado = await reenviarBriefing(db, nova, vendedor);
  if (briefingEnviado) nova = await exigirTransferencia(db, t.id);
  await registrarEvento(db, t.lead_id, "transferencia_reatribuida", `Conversa passada de ${anterior?.nome ?? "ninguém"} para ${vendedor.nome}`, { transferencia_id: t.id, de: anterior?.id ?? null, para: vendedor.id, briefing_enviado: briefingEnviado });
  return nova;
}

/** O texto do briefing é o mesmo; o que muda é quem recebe. */
async function reenviarBriefing(db: Db, t: Transferencia, vendedor: Vendedor): Promise<boolean> {
  if (!t.briefing) return false;
  return await enviarBriefingAoVendedor(db, t, vendedor, t.briefing);
}

// ---------------------------------------------------------------------------
// apoio
// ---------------------------------------------------------------------------

function agora(): string { return new Date().toISOString(); }
function texto(v: unknown): string { return typeof v === "string" ? v.trim() : ""; }

async function exigirTransferencia(db: Db, id: unknown): Promise<Transferencia> {
  const tid = texto(id);
  if (!tid) throw new Error("transferencia_id obrigatório");
  const { data, error } = await db.from("transferencias").select("*").eq("id", tid).maybeSingle();
  if (error) throw new Error("transferencias: " + error.message);
  if (!data) throw new Error("Transferência não encontrada.");
  return data as Transferencia;
}

async function atualizar(db: Db, id: string, mudanca: Record<string, unknown>): Promise<Transferencia> {
  const { data, error } = await db.from("transferencias").update(mudanca).eq("id", id).select("*").single();
  if (error || !data) throw new Error("não consegui atualizar a transferência: " + (error?.message ?? "sem linha"));
  return data as Transferencia;
}

async function detalhar(db: Db, t: Transferencia): Promise<TransferenciaDetalhada> {
  const [{ data: lead }, vendedor, { data: gatilho }] = await Promise.all([
    db.from("leads").select("nome, nome_whatsapp, telefone").eq("id", t.lead_id).maybeSingle(),
    vendedorPorId(db, t.vendedor_id),
    t.gatilho_id ? db.from("gatilhos_transferencia").select("nome").eq("id", t.gatilho_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return {
    ...t,
    lead_nome: (lead?.nome ?? lead?.nome_whatsapp ?? null) as string | null,
    telefone: (lead?.telefone ?? "") as string,
    vendedor_nome: vendedor?.nome ?? null,
    gatilho_nome: (gatilho?.nome ?? null) as string | null,
  };
}
