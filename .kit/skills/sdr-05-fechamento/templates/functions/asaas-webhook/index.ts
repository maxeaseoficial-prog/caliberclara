// SDR Kit · asaas-webhook: recebe os eventos de cobrança do Asaas (header asaas-access-token = cofre asaas:token_webhook).
// PAYMENT_RECEIVED/CONFIRMED marca pagamento e pedido como pagos, baixa estoque, leva o lead a "pago" e avisa no WhatsApp.
// Pública (verify_jwt=false), idempotente, responde 200 mesmo em falha (o erro fica em lead_eventos).
import { dbServico, registrarEvento, type Db } from "../_shared/db.ts";
import { chave } from "../_shared/cofre.ts";
import { chamarFuncao } from "../_shared/ambiente.ts";
import { json, lerJson, preflight } from "../_shared/cors.ts";
import { limparParaWhatsApp } from "../_shared/texto.ts";

const FUNCAO = "asaas-webhook";
const VERSAO = "2026-09-07.1";
const EVENTOS_PAGO = new Set(["PAYMENT_RECEIVED", "PAYMENT_CONFIRMED"]);
const STATUS_POR_EVENTO: Record<string, string> = { PAYMENT_REFUNDED: "estornado", PAYMENT_DELETED: "cancelado", PAYMENT_CHARGEBACK_REQUESTED: "estornado" };

interface PagamentoAsaas { id?: string; status?: string; value?: number; externalReference?: string; paymentDate?: string; billingType?: string; invoiceUrl?: string }
interface EventoAsaas { id?: string; event?: string; dateCreated?: string; payment?: PagamentoAsaas }

interface Pagamento { id: string; pedido_id: string; status: string; valor: number }
interface Pedido { id: string; numero: number; lead_id: string; status: string; total: number }
interface Item { produto_id: string | null; quantidade: number; nome: string }

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("ping")) return json({ funcao: FUNCAO, versao: VERSAO });
  if (req.method !== "POST") return json({ erro: "metodo nao permitido" }, 405);

  let db: Db | null = null;
  try {
    db = dbServico();
    const esperado = await chave(db, "asaas", "token_webhook");
    const recebido = req.headers.get("asaas-access-token") ?? "";
    if (!esperado || !recebido || recebido !== esperado) {
      await registrarEvento(db, null, "webhook_recusado", "Asaas: token do webhook diferente do cofre (asaas:token_webhook)", { configurado: !!esperado });
      return json({ erro: "token invalido" }, 403);
    }

    const corpo = await lerJson<EventoAsaas>(req);
    const evento = String(corpo.event ?? "").toUpperCase();
    const pag = corpo.payment ?? {};
    if (!pag.id) {
      await registrarEvento(db, null, "pagamento_desconhecido", `Asaas: evento ${evento || "?"} sem payment.id`, { evento: corpo });
      return json({ ok: true, ignorado: true, motivo: "sem payment.id" });
    }

    const pagamento = await localizarPagamento(db, pag);
    if (!pagamento) {
      await registrarEvento(db, null, "pagamento_desconhecido", `Asaas: cobrança ${pag.id} (${evento}) não corresponde a nenhum pagamento do sistema`, { evento: corpo });
      return json({ ok: true, ignorado: true, motivo: "pagamento nao encontrado" });
    }
    const { data: pedidoData } = await db.from("pedidos").select("id, numero, lead_id, status, total").eq("id", pagamento.pedido_id).maybeSingle();
    const pedido = pedidoData as Pedido | null;
    if (!pedido) {
      await registrarEvento(db, null, "pagamento_desconhecido", `Asaas: pagamento ${pagamento.id} sem pedido`, { evento: corpo });
      return json({ ok: true, ignorado: true, motivo: "pedido nao encontrado" });
    }

    if (!EVENTOS_PAGO.has(evento)) {
      const novoStatus = STATUS_POR_EVENTO[evento];
      if (novoStatus) await db.from("pagamentos").update({ status: novoStatus, evento_bruto: corpo }).eq("id", pagamento.id);
      await registrarEvento(db, pedido.lead_id, "pagamento_evento", `Asaas: ${evento} na cobrança do pedido #${pedido.numero}${novoStatus ? " (" + novoStatus + ")" : ""}`, { evento, pedido_id: pedido.id, id_externo: pag.id, status_asaas: pag.status ?? null });
      return json({ ok: true, evento, registrado: true });
    }

    if (pagamento.status === "pago") return json({ ok: true, ja_processado: true, pedido: pedido.numero });

    const agora = new Date().toISOString();
    const { error: pagErr } = await db.from("pagamentos").update({ status: "pago", evento_bruto: corpo, confirmado_em: agora }).eq("id", pagamento.id).neq("status", "pago");
    if (pagErr) throw new Error("falha ao marcar pagamento: " + pagErr.message);

    if (["aguardando_pagamento", "cancelado"].includes(pedido.status)) {
      const { error } = await db.from("pedidos").update({ status: "pago", pago_em: agora }).eq("id", pedido.id);
      if (error) throw new Error("falha ao marcar pedido: " + error.message);
      if (pedido.status === "cancelado") await registrarEvento(db, pedido.lead_id, "alerta", `Pedido #${pedido.numero} estava cancelado e foi pago; confira com o cliente`, { pedido_id: pedido.id });
    }

    const { data: itensData } = await db.from("pedido_itens").select("produto_id, quantidade, nome").eq("pedido_id", pedido.id);
    const itens = (itensData ?? []) as Item[];
    const prazo = await baixarEstoque(db, itens);

    const { data: leadData } = await db.from("leads").select("id, nome, nome_whatsapp, etapa, score").eq("id", pedido.lead_id).maybeSingle();
    const lead = leadData as { id: string; nome: string | null; nome_whatsapp: string | null; etapa: string; score: number } | null;
    if (lead) {
      const etapaNova = ["enviado"].includes(lead.etapa) ? lead.etapa : "pago";
      await db.from("leads").update({ etapa: etapaNova, score: 100, temperatura: "quente" }).eq("id", lead.id);
      if (etapaNova !== lead.etapa) await registrarEvento(db, lead.id, "etapa_alterada", `Etapa: ${lead.etapa} → pago (pedido #${pedido.numero})`, { de: lead.etapa, para: "pago", pedido_id: pedido.id });
      if (lead.score !== 100) await registrarEvento(db, lead.id, "score_alterado", `Score: ${lead.score} → 100 (pagamento confirmado)`, { de: lead.score, para: 100 });
      const { error: rpcErr } = await db.rpc("cancelar_regua", { p_lead_id: lead.id, p_motivo: "comprou" });
      if (rpcErr) console.warn("cancelar_regua indisponível:", rpcErr.message);
    }

    await registrarEvento(db, pedido.lead_id, "pagamento_confirmado", `Pagamento do pedido #${pedido.numero} confirmado (${evento}): R$ ${Number(pag.value ?? pagamento.valor).toFixed(2)}`, { pedido_id: pedido.id, id_externo: pag.id, evento, valor: pag.value ?? pagamento.valor, forma: pag.billingType ?? null });

    // aviso curto ao cliente
    const nome = (lead?.nome ?? "").trim().split(" ")[0];
    const prazoTxt = prazo > 0 ? `sai em até ${prazo} dia${prazo === 1 ? "" : "s"} útil${prazo === 1 ? "" : "eis"}` : "sai em breve";
    const texto = limparParaWhatsApp(`Pagamento confirmado${nome ? ", " + nome : ""}! Seu pedido #${pedido.numero} já está sendo preparado e ${prazoTxt}. Assim que postar, te mando o código de rastreio por aqui.`);
    const envio = await enviarWhatsApp(db, { lead_id: pedido.lead_id, texto, autor: "agente" });
    if (!envio.enviado) {
      await registrarEvento(db, pedido.lead_id, envio.motivo ? "aviso_bloqueado" : "erro", `Pagamento confirmado, mas o aviso no WhatsApp não saiu: ${envio.motivo ?? envio.erro ?? "?"}`, { pedido_id: pedido.id, motivo: envio.motivo ?? null });
    }

    return json({ ok: true, evento, pedido: pedido.numero, pago: true });
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    console.error(FUNCAO, msg);
    if (db) await registrarEvento(db, null, "erro", `${FUNCAO}: ${msg}`, { funcao: FUNCAO });
    return json({ ok: false, erro: msg }, 200);
  }
});

/** whatsapp-envio responde 200 com { enviado, motivo?, erro? }: bloqueio de configuração vem em motivo, falha em erro. */
async function enviarWhatsApp(db: Db, corpo: { lead_id: string; texto: string; autor: "agente" }): Promise<{ enviado: boolean; motivo?: string; erro?: string }> {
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

/** pagamentos.id_externo = payment.id; se não houver, aceita cobrança criada à mão no painel com externalReference = id do pedido. */
async function localizarPagamento(db: Db, pag: PagamentoAsaas): Promise<Pagamento | null> {
  const { data } = await db.from("pagamentos").select("id, pedido_id, status, valor").eq("id_externo", pag.id!).maybeSingle();
  if (data) return data as Pagamento;
  const ref = (pag.externalReference ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(ref)) return null;
  const { data: pedido } = await db.from("pedidos").select("id, total").eq("id", ref).maybeSingle();
  if (!pedido) return null;
  const { data: criado, error } = await db.from("pagamentos").insert({ pedido_id: pedido.id, provedor: "asaas", id_externo: pag.id, link: pag.invoiceUrl ?? null, status: "pendente", valor: Number(pag.value ?? pedido.total) }).select("id, pedido_id, status, valor").single();
  if (error || !criado) return null;
  return criado as Pagamento;
}

/** Baixa o estoque de cada item sem ficar negativo e devolve o maior prazo de envio entre eles. */
async function baixarEstoque(db: Db, itens: Item[]): Promise<number> {
  let prazo = 0;
  for (const it of itens) {
    if (!it.produto_id) continue;
    const { data } = await db.from("produtos").select("estoque, prazo_envio_dias").eq("id", it.produto_id).maybeSingle();
    if (!data) continue;
    const p = data as { estoque: number; prazo_envio_dias: number };
    prazo = Math.max(prazo, Number(p.prazo_envio_dias ?? 0));
    const novo = Math.max(0, Number(p.estoque ?? 0) - Number(it.quantidade ?? 0));
    await db.from("produtos").update({ estoque: novo }).eq("id", it.produto_id);
  }
  return prazo;
}
