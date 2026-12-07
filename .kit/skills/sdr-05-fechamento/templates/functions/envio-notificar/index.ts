// SDR Kit · envio-notificar: avisa o cliente pelo WhatsApp que o pedido foi postado, com o link de rastreio.
// Chamada pelo gatilho envios_rastreio (chamar_funcao) quando alguém preenche o código na tela Pedidos.
// Interna (x-token-interno). Idempotente: se envios.notificado_em já estiver preenchido, não reenvia.
import { dbServico, registrarEvento, type Db } from "../_shared/db.ts";
import { chamarFuncao, exigirInterno } from "../_shared/ambiente.ts";
import { json, lerJson, preflight } from "../_shared/cors.ts";
import { limparParaWhatsApp } from "../_shared/texto.ts";

const FUNCAO = "envio-notificar";
const VERSAO = "2026-09-07.1";

interface Envio { id: string; pedido_id: string; transportadora: string | null; codigo_rastreio: string | null; url_rastreio: string | null; status: string; notificado_em: string | null }
interface Pedido { id: string; numero: number; lead_id: string; status: string }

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

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("ping")) return json({ funcao: FUNCAO, versao: VERSAO });

  let db: Db | null = null;
  let leadId: string | null = null;
  try {
    db = dbServico();
    if (!(await exigirInterno(req, db))) return json({ erro: "nao autorizado" }, 401);
    const corpo = await lerJson<{ pedido_id?: string }>(req);
    const pedidoId = String(corpo.pedido_id ?? "").trim();
    if (!pedidoId) return json({ erro: "pedido_id obrigatorio" }, 400);

    const { data: envioData } = await db.from("envios").select("*").eq("pedido_id", pedidoId).maybeSingle();
    const envio = envioData as Envio | null;
    if (!envio) return json({ erro: "envio nao encontrado para este pedido" }, 404);
    const { data: pedidoData } = await db.from("pedidos").select("id, numero, lead_id, status").eq("id", pedidoId).maybeSingle();
    const pedido = pedidoData as Pedido | null;
    if (!pedido) return json({ erro: "pedido nao encontrado" }, 404);
    leadId = pedido.lead_id;

    if (envio.notificado_em) return json({ ok: true, ja_notificado: true, notificado_em: envio.notificado_em });
    if (!envio.codigo_rastreio) return json({ ok: false, erro: "envio ainda sem codigo de rastreio" }, 200);

    const link = envio.url_rastreio ?? `https://www.linkcorreios.com.br/?id=${envio.codigo_rastreio}`;
    const texto = limparParaWhatsApp(
      `Seu pedido #${pedido.numero} foi postado${envio.transportadora ? " pela " + envio.transportadora : ""}. Código ${envio.codigo_rastreio}. Acompanhe aqui: ${link}`,
    );
    const resultado = await enviarWhatsApp(db, { lead_id: pedido.lead_id, texto, autor: "agente" });
    if (!resultado.enviado && resultado.motivo) {
      await registrarEvento(db, pedido.lead_id, "aviso_bloqueado", `Rastreio do pedido #${pedido.numero} não enviado: ${resultado.motivo}`, { pedido_id: pedido.id, motivo: resultado.motivo });
      return json({ ok: false, motivo: resultado.motivo }, 200);
    }
    if (!resultado.enviado) throw new Error(resultado.erro ?? "whatsapp-envio sem resposta");

    const agora = new Date().toISOString();
    const { error } = await db.from("envios").update({ notificado_em: agora }).eq("id", envio.id);
    if (error) throw new Error("falha ao marcar notificado_em: " + error.message);
    await registrarEvento(db, pedido.lead_id, "rastreio_enviado", `Rastreio do pedido #${pedido.numero} enviado: ${envio.codigo_rastreio}`, { pedido_id: pedido.id, codigo_rastreio: envio.codigo_rastreio, url_rastreio: link, transportadora: envio.transportadora });
    return json({ ok: true, pedido: pedido.numero, notificado_em: agora });
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    console.error(FUNCAO, msg);
    if (db) await registrarEvento(db, leadId, "erro", `${FUNCAO}: ${msg}`, { funcao: FUNCAO });
    return json({ ok: false, erro: msg }, 500);
  }
});
