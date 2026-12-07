// SDR Kit · painel-resumo: os números do Painel em uma chamada: leads por temperatura, novos hoje,
// tempo médio da primeira resposta do agente (7 dias), pedidos pagos no mês e a lista "precisa de humano".
// Usuário autenticado do app (ou chamada interna). GET ?ping=1 devolve a versão. Só leitura.
// Etapa 7: acrescenta `transferencias_abertas` (transferências vivas com lead, vendedor, gatilho e resumo do briefing).
import { json, preflight } from "../_shared/cors.ts";
import { configuracoes, dbServico, type Db } from "../_shared/db.ts";
import { exigirInterno } from "../_shared/ambiente.ts";
import { temTabelaPedidos } from "../_shared/ferramentas.ts";

const FUNCAO = "painel-resumo";
const VERSAO = "20260907-1300";
const DIAS_PRIMEIRA_RESPOSTA = 7;
const LEADS_MEDIDOS_MAX = 500;
const MENSAGENS_MEDIDAS_MAX = 5000;
const HUMANO_MAX = 50;
const TRANSFERENCIAS_MAX = 50;

const ROTULO_OBJECAO: Record<string, string> = { preco: "preço", prazo: "prazo", confianca: "confiança", indecisao: "indecisão" };

/* ── autenticação: JWT de usuário do app, ou token interno ── */
async function usuarioAutenticado(req: Request, db: Db): Promise<boolean> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data, error } = await db.auth.getUser(token);
  return !error && !!data?.user;
}

/* ── datas no fuso da loja ── */
function deslocamentoIso(fuso: string, data: Date): string {
  const parte = new Intl.DateTimeFormat("en-US", { timeZone: fuso, timeZoneName: "longOffset" }).formatToParts(data).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = parte.match(/([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] ?? "00"}` : "+00:00";
}
function dataNoFuso(fuso: string, data: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(data); // AAAA-MM-DD
}
function inicioDoDia(fuso: string, agora = new Date()): Date {
  return new Date(`${dataNoFuso(fuso, agora)}T00:00:00${deslocamentoIso(fuso, agora)}`);
}
function inicioDoMes(fuso: string, agora = new Date()): Date {
  return new Date(`${dataNoFuso(fuso, agora).slice(0, 7)}-01T00:00:00${deslocamentoIso(fuso, agora)}`);
}

/* ── blocos do painel ── */
interface FiltroLeads { coluna: string; op: "eq" | "gte"; valor: string }

async function contar(db: Db, f: FiltroLeads): Promise<number> {
  const base = db.from("leads").select("id", { count: "exact", head: true });
  const { count, error } = await (f.op === "eq" ? base.eq(f.coluna, f.valor) : base.gte(f.coluna, f.valor));
  if (error) throw new Error("contagem de leads falhou: " + error.message);
  return count ?? 0;
}

async function leadsPorTemperatura(db: Db) {
  const [frio, morno, quente] = await Promise.all(
    (["frio", "morno", "quente"] as const).map((t) => contar(db, { coluna: "temperatura", op: "eq", valor: t })),
  );
  return { frio, morno, quente, total: frio + morno + quente };
}

async function primeiraResposta(db: Db) {
  const desde = new Date(Date.now() - DIAS_PRIMEIRA_RESPOSTA * 24 * 60 * 60_000).toISOString();
  const { data: leads, error: eLeads } = await db.from("leads").select("id").gte("criado_em", desde).limit(LEADS_MEDIDOS_MAX);
  if (eLeads) throw new Error("leitura dos leads recentes falhou: " + eLeads.message);
  const ids = (leads ?? []).map((l) => l.id as string);
  if (!ids.length) return { media_segundos: null, leads_medidos: 0, dias: DIAS_PRIMEIRA_RESPOSTA };

  const { data: msgs, error: eMsgs } = await db.from("mensagens").select("lead_id, direcao, autor, criado_em")
    .in("lead_id", ids).neq("origem", "historico").order("criado_em", { ascending: true }).limit(MENSAGENS_MEDIDAS_MAX);
  if (eMsgs) throw new Error("leitura das mensagens falhou: " + eMsgs.message);

  const primeiraEntrada = new Map<string, number>();
  const primeiraAgente = new Map<string, number>();
  for (const m of msgs ?? []) {
    const t = new Date(m.criado_em as string).getTime();
    if (m.direcao === "entrada") { if (!primeiraEntrada.has(m.lead_id)) primeiraEntrada.set(m.lead_id, t); continue; }
    if (m.autor === "agente" && primeiraEntrada.has(m.lead_id) && !primeiraAgente.has(m.lead_id)) primeiraAgente.set(m.lead_id, t);
  }
  const diffs = [...primeiraAgente].map(([id, t]) => t - (primeiraEntrada.get(id) ?? t)).filter((d) => d >= 0);
  const media = diffs.length ? Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length / 1000) : null;
  return { media_segundos: media, leads_medidos: diffs.length, dias: DIAS_PRIMEIRA_RESPOSTA };
}

async function pedidosDoMes(db: Db, fuso: string) {
  if (!(await temTabelaPedidos(db))) return { disponivel: false, quantidade: 0, total: 0 };
  const { data, error } = await db.from("pedidos").select("total").in("status", ["pago", "enviado", "entregue"]).gte("pago_em", inicioDoMes(fuso).toISOString());
  if (error) throw new Error("leitura dos pedidos falhou: " + error.message);
  const total = (data ?? []).reduce((s, p) => s + Number(p.total ?? 0), 0);
  return { disponivel: true, quantidade: (data ?? []).length, total: Math.round(total * 100) / 100 };
}

interface LeadHumano { id: string; nome: string | null; nome_whatsapp: string | null; telefone: string; etapa: string; temperatura: string; sentimento: string | null; objecao: string | null; atendimento_humano: boolean; resumo_ia: string | null; ultima_mensagem_em: string | null }

function motivoHumano(l: LeadHumano): string {
  if (l.atendimento_humano) return "Atendimento transferido para uma pessoa";
  if (l.sentimento === "frustrado") return "Cliente frustrado na conversa";
  return `Lead quente com objeção de ${ROTULO_OBJECAO[l.objecao ?? ""] ?? l.objecao ?? "algo"}`;
}

async function precisaDeHumano(db: Db) {
  const { data, error } = await db.from("leads")
    .select("id, nome, nome_whatsapp, telefone, etapa, temperatura, sentimento, objecao, atendimento_humano, resumo_ia, ultima_mensagem_em")
    .or("atendimento_humano.eq.true,sentimento.eq.frustrado,and(temperatura.eq.quente,objecao.neq.nenhuma)")
    .neq("etapa", "perdido")
    .order("ultima_mensagem_em", { ascending: false, nullsFirst: false })
    .limit(HUMANO_MAX);
  if (error) throw new Error("lista de humano falhou: " + error.message);
  return ((data ?? []) as LeadHumano[]).map((l) => ({
    id: l.id, nome: l.nome ?? l.nome_whatsapp ?? null, telefone: l.telefone, motivo: motivoHumano(l),
    etapa: l.etapa, temperatura: l.temperatura, resumo: l.resumo_ia, ultima_mensagem_em: l.ultima_mensagem_em,
  }));
}

interface TransferenciaAberta { id: string; lead_id: string; lead_nome: string | null; telefone: string; vendedor_id: string | null; vendedor_nome: string | null; gatilho_id: string | null; gatilho_nome: string | null; motivo: string | null; briefing: string | null; status: string; criado_em: string; assumida_em: string | null }

/** Duas linhas do briefing para o card: "Quer:" e "Faça:"; se não houver, as duas primeiras depois do cabeçalho. */
function resumoDoBriefing(briefing: string | null): string {
  const linhas = (briefing ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const quer = linhas.find((l) => l.startsWith("Quer:"));
  const faca = linhas.find((l) => l.startsWith("Faça:"));
  const escolhidas = [quer, faca].filter((l): l is string => !!l);
  return (escolhidas.length ? escolhidas : linhas.slice(2, 4)).join("\n");
}

/** Transferências vivas (etapa 7). Sem a função no banco (etapa não aplicada), lista vazia. */
async function transferenciasAbertas(db: Db) {
  const { data, error } = await db.rpc("transferencias_abertas");
  if (error) {
    if (/does not exist|could not find/i.test(error.message ?? "") || error.code === "PGRST202" || error.code === "42883") return [];
    throw new Error("lista de transferências falhou: " + error.message);
  }
  return ((data ?? []) as TransferenciaAberta[]).slice(0, TRANSFERENCIAS_MAX).map((t) => ({
    id: t.id, lead_id: t.lead_id, lead_nome: t.lead_nome, telefone: t.telefone, vendedor_id: t.vendedor_id, vendedor_nome: t.vendedor_nome,
    gatilho_id: t.gatilho_id, gatilho_nome: t.gatilho_nome, motivo: t.motivo, briefing_resumo: resumoDoBriefing(t.briefing),
    status: t.status, criado_em: t.criado_em, assumida_em: t.assumida_em,
  }));
}

async function resumo(db: Db) {
  const cfg = await configuracoes(db);
  const [porTemperatura, novosHoje, resposta, pedidos, humano, transferencias] = await Promise.all([
    leadsPorTemperatura(db),
    contar(db, { coluna: "criado_em", op: "gte", valor: inicioDoDia(cfg.fuso).toISOString() }),
    primeiraResposta(db),
    pedidosDoMes(db, cfg.fuso),
    precisaDeHumano(db),
    transferenciasAbertas(db),
  ]);
  return {
    ok: true,
    gerado_em: new Date().toISOString(),
    leads_por_temperatura: porTemperatura,
    novos_hoje: novosHoje,
    primeira_resposta: resposta,
    pedidos_mes: pedidos,
    precisa_de_humano: humano,
    transferencias_abertas: transferencias,
  };
}

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("ping")) return json({ funcao: FUNCAO, versao: VERSAO });

  let db: Db;
  try { db = dbServico(); } catch (e) { return json({ ok: false, erro: (e as Error).message }, 500); }
  if (!(await exigirInterno(req, db)) && !(await usuarioAutenticado(req, db))) return json({ ok: false, erro: "faça login para ver o painel" }, 401);

  try {
    return json(await resumo(db));
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    console.error(`[${FUNCAO}]`, erro);
    return json({ ok: false, erro }, 500);
  }
});
