// fila-tick · interna, chamada pelo cron a cada 10 s quando há item vencido. Reivindica até 20 leads da
// fila_processamento de forma atômica e chama agente-sdr para cada um (5 em paralelo). Se o agente falhar,
// devolve o lead à fila com +30 s até 3 tentativas; depois registra `erro` em lead_eventos e desiste.
import { json, mensagemDeErro, ping, preflight } from "../_shared/cors.ts";
import { dbServico, registrarEvento, type Db } from "../_shared/db.ts";
import { chamarFuncao, exigirInterno } from "../_shared/ambiente.ts";

const FUNCAO = "fila-tick";
const VERSAO = "2026-09-07-1";
const LOTE = 20;
const PARALELO = 5;
const MAX_TENTATIVAS = 3;
const ESPERA_RETENTATIVA_MS = 30_000;

interface ItemFila { lead_id: string; processar_em: string; tentativas: number }
interface Resultado { processados: number; sucesso: number; reagendados: number; desistidos: number; erros: string[] }

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const pg = ping(req, FUNCAO, VERSAO); if (pg) return pg;

  const db = dbServico();
  try {
    if (!(await exigirInterno(req, db))) return json({ ok: false, erro: "chamada interna apenas" }, 401);

    const { data, error } = await db.rpc("reivindicar_fila", { p_limite: LOTE });
    if (error) throw new Error("reivindicar_fila: " + error.message);
    const itens = (data ?? []) as ItemFila[];
    if (!itens.length) return json({ ok: true, processados: 0 });

    const r: Resultado = { processados: itens.length, sucesso: 0, reagendados: 0, desistidos: 0, erros: [] };
    await emParalelo(itens, PARALELO, (item) => processarItem(db, item, r));
    console.log(`[${FUNCAO}]`, JSON.stringify({ ...r, erros: r.erros.length }));
    return json({ ok: true, ...r });
  } catch (e) {
    const erro = mensagemDeErro(e);
    console.error(`[${FUNCAO}]`, erro);
    await registrarEvento(db, null, "erro", `fila-tick: ${erro}`, { funcao: FUNCAO }).catch(() => {});
    return json({ ok: false, erro }, 500);
  }
});

async function processarItem(db: Db, item: ItemFila, r: Resultado): Promise<void> {
  let falha: string | null = null;
  let definitivo = false;
  try {
    const resp = await chamarFuncao(db, "agente-sdr", { lead_id: item.lead_id }, true);
    if (!resp) falha = "sem resposta";
    else if (resp.status === 404) { falha = "função agente-sdr não publicada (etapa 3)"; definitivo = true; }
    else if (!resp.ok) falha = `agente-sdr respondeu ${resp.status}: ${(await resp.text().catch(() => "")).slice(0, 300)}`;
    else await resp.text().catch(() => "");
  } catch (e) {
    falha = mensagemDeErro(e);
  }

  if (!falha) { r.sucesso++; return; }
  r.erros.push(`${item.lead_id}: ${falha}`);
  const tentativas = (item.tentativas ?? 0) + 1;

  if (!definitivo && tentativas < MAX_TENTATIVAS) {
    // devolve à fila; se o lead mandou outra mensagem nesse meio-tempo, a linha nova prevalece (upsert)
    const { error } = await db.from("fila_processamento").upsert(
      { lead_id: item.lead_id, processar_em: new Date(Date.now() + ESPERA_RETENTATIVA_MS).toISOString(), tentativas },
      { onConflict: "lead_id" },
    );
    if (error) console.error(`[${FUNCAO}] reagendar ${item.lead_id}:`, error.message);
    r.reagendados++;
    return;
  }

  r.desistidos++;
  await registrarEvento(db, item.lead_id, "erro", `Agente não respondeu após ${tentativas} tentativa(s): ${falha}`, { tentativas, funcao: FUNCAO });
}

/** Roda `fn` sobre os itens com no máximo `limite` em voo ao mesmo tempo. */
async function emParalelo<T>(itens: T[], limite: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  const trabalhador = async () => { while (i < itens.length) { const item = itens[i++]; await fn(item); } };
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, trabalhador));
}
