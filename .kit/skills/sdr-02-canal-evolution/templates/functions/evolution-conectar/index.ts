// evolution-conectar · chamada pelo app (usuário autenticado) para ligar o WhatsApp da loja na Evolution:
// testa o servidor, cria/reaproveita a instância com webhook apontando para whatsapp-entrada, entrega QR
// ou código de pareamento, consulta o estado, reconecta e desconecta. Sempre devolve a linha de whatsapp_instancias.
// Etapa 7: com `vendedor_id` no corpo, todas as ações (menos `testar`, que é global) operam na instância própria do
// vendedor (`vendedor-<slug do nome>`, linha com vendedor_id). Histórico só é importado para a instância da loja.
import { json, lerJson, mensagemDeErro, ping, preflight } from "../_shared/cors.ts";
import { configuracoes, dbServico, registrarEvento, type Db } from "../_shared/db.ts";
import { chamarFuncao, exigirInterno, tokenInterno, usuarioAutenticado } from "../_shared/ambiente.ts";
import { Evolution, resumoInstancia, type RespostaQr } from "../_shared/evolution.ts";
import { normalizarTelefone, slug } from "../_shared/texto.ts";

const FUNCAO = "evolution-conectar";
const VERSAO = "20260907-1300";

type Acao = "testar" | "criar" | "qr" | "pareamento" | "status" | "reconectar" | "desconectar";
type StatusInstancia = "desconectado" | "aguardando_leitura" | "conectando" | "conectado";

interface Instancia {
  id: string; nome: string; status: StatusInstancia; numero: string | null; nome_perfil: string | null;
  qr_base64: string | null; codigo_pareamento: string | null; qr_atualizado_em: string | null; conectado_em: string | null;
  ultimo_evento_em: string | null; historico_importado: boolean; historico_conversas: number; vendedor_id?: string | null;
}
interface Vendedor { id: string; nome: string; telefone: string; ativo: boolean }
/** Quem é o dono da instância nesta chamada: a loja (null) ou um vendedor. */
interface Dono { vendedor: Vendedor | null }

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const pg = ping(req, FUNCAO, VERSAO); if (pg) return pg;

  const db = dbServico();
  let dono: Dono = { vendedor: null };
  try {
    const usuario = await usuarioAutenticado(req, db);
    if (!usuario && !(await exigirInterno(req, db))) return json({ ok: false, erro: "Faça login para conectar o WhatsApp." }, 401);

    const corpo = await lerJson<{ acao?: Acao; numero?: string; vendedor_id?: string }>(req);
    const acao = corpo.acao;
    if (!acao) return json({ ok: false, erro: "Informe a ação: testar, criar, qr, pareamento, status, reconectar ou desconectar." }, 400);
    dono = await resolverDono(db, corpo.vendedor_id);

    const resposta = await executar(db, acao, dono, corpo.numero);
    return json({ ok: true, instancia: await instanciaAtual(db, dono), vendedor: dono.vendedor ? { id: dono.vendedor.id, nome: dono.vendedor.nome } : null, ...resposta });
  } catch (e) {
    // 200 com ok:false: o front (supabase.functions.invoke) esconde o corpo de respostas não-2xx
    const erro = mensagemDeErro(e);
    console.error(`[${FUNCAO}]`, erro);
    await registrarEvento(db, null, "erro", `Conexão WhatsApp${dono.vendedor ? ` (vendedor ${dono.vendedor.nome})` : ""}: ${erro}`, { funcao: FUNCAO, vendedor_id: dono.vendedor?.id ?? null });
    return json({ ok: false, erro, instancia: await instanciaAtual(db, dono).catch(() => null) });
  }
});

async function executar(db: Db, acao: Acao, dono: Dono, numero?: string): Promise<Record<string, unknown>> {
  switch (acao) {
    case "testar": return await testar(db);
    case "criar": return await criar(db, dono);
    case "qr": return await renovarQr(db, dono);
    case "pareamento": return await pareamento(db, dono, numero);
    case "status": return await status(db, dono);
    case "reconectar": return await reconectar(db, dono);
    case "desconectar": return await desconectar(db, dono);
    default: throw new Error(`Ação desconhecida: ${acao}`);
  }
}

// ---------------------------------------------------------------------------
// ações
// ---------------------------------------------------------------------------

async function testar(db: Db) {
  const ev = await Evolution.doCofre(db);
  const lista = await ev.ping();
  return { servidor_ok: true, instancias_no_servidor: Array.isArray(lista) ? lista.length : 0 };
}

async function criar(db: Db, dono: Dono) {
  const ev = await Evolution.doCofre(db);
  const cfg = await configuracoes(db);
  const existente = await instanciaAtual(db, dono);
  const nome = existente?.nome ?? nomeDaInstancia(cfg.nome_loja, dono);
  const webhookUrl = await urlWebhook(db);

  const noServidor = (await ev.listarInstancias()).map(resumoInstancia).find((i) => i.nome === nome) ?? null;
  let qr: RespostaQr | null = null;
  if (!noServidor) {
    const criada = await ev.criarInstancia(nome, webhookUrl);
    qr = criada.qrcode ?? null;
    console.log(`[${FUNCAO}] instância criada: ${nome}`);
  } else {
    console.log(`[${FUNCAO}] instância reaproveitada: ${nome} (${noServidor.estado})`);
  }
  // garante webhook e configurações mesmo quando a instância já existia
  await ev.definirWebhook(nome, webhookUrl).catch((e) => console.warn(`[${FUNCAO}] webhook`, mensagemDeErro(e)));
  await ev.definirConfiguracoes(nome).catch((e) => console.warn(`[${FUNCAO}] settings`, mensagemDeErro(e)));

  if (noServidor?.estado === "open") {
    await gravar(db, nome, dono, { status: "conectado", conectado_em: existente?.conectado_em ?? agora(), qr_base64: null, codigo_pareamento: null, numero: noServidor.numero, nome_perfil: noServidor.nomePerfil });
    await dispararHistorico(db, nome, dono);
    return { reaproveitada: true, conectada: true };
  }

  if (!qr?.base64) qr = await ev.conectar(nome);
  if (qr?.instance?.state === "open") {
    await gravar(db, nome, dono, { status: "conectado", conectado_em: agora(), qr_base64: null, codigo_pareamento: null });
    await dispararHistorico(db, nome, dono);
    return { reaproveitada: !!noServidor, conectada: true };
  }
  await gravar(db, nome, dono, {
    status: qr?.base64 ? "aguardando_leitura" : "conectando",
    qr_base64: qr?.base64 ?? null, qr_atualizado_em: qr?.base64 ? agora() : null,
    codigo_pareamento: qr?.pairingCode ?? null, conectado_em: null,
  });
  return { reaproveitada: !!noServidor, conectada: false };
}

async function renovarQr(db: Db, dono: Dono) {
  const ev = await Evolution.doCofre(db);
  const inst = await exigirInstancia(db, dono);
  const r = await ev.conectar(inst.nome);
  if (r.instance?.state === "open") {
    await gravar(db, inst.nome, dono, { status: "conectado", conectado_em: inst.conectado_em ?? agora(), qr_base64: null, codigo_pareamento: null });
    await dispararHistorico(db, inst.nome, dono);
    return { conectada: true };
  }
  await gravar(db, inst.nome, dono, { status: r.base64 ? "aguardando_leitura" : "conectando", qr_base64: r.base64 ?? null, qr_atualizado_em: r.base64 ? agora() : null, codigo_pareamento: r.pairingCode ?? null });
  return { conectada: false, qr_renovado: !!r.base64 };
}

async function pareamento(db: Db, dono: Dono, numero?: string) {
  const tel = numero ? normalizarTelefone(numero) : dono.vendedor ? normalizarTelefone(dono.vendedor.telefone) : null;
  if (!tel) throw new Error("Informe o número do WhatsApp com DDD (ex.: 48999990000) para gerar o código.");
  const ev = await Evolution.doCofre(db);
  const inst = await exigirInstancia(db, dono);
  const r = await ev.conectar(inst.nome, tel);
  const codigo = r.pairingCode ?? r.code ?? null;
  if (!codigo) throw new Error("A Evolution não devolveu código de pareamento. Tente o QR code.");
  await gravar(db, inst.nome, dono, { status: "aguardando_leitura", codigo_pareamento: codigo, numero: tel, qr_atualizado_em: agora() });
  return { codigo_pareamento: codigo };
}

async function status(db: Db, dono: Dono) {
  const ev = await Evolution.doCofre(db);
  const inst = await exigirInstancia(db, dono);
  let estado = "close";
  try {
    const r = await ev.estado(inst.nome);
    estado = String(r.instance?.state ?? r.state ?? "close");
  } catch (e) {
    // instância sumiu do servidor: fica desconectada no banco
    console.warn(`[${FUNCAO}] connectionState`, mensagemDeErro(e));
  }
  const novo = mapearEstado(estado);
  const mudanca: Partial<Instancia> = { status: novo, ultimo_evento_em: agora() };
  if (novo === "conectado") {
    mudanca.qr_base64 = null; mudanca.codigo_pareamento = null;
    if (inst.status !== "conectado" || !inst.conectado_em) mudanca.conectado_em = agora();
    // número e nome do perfil vêm da listagem de instâncias
    try {
      const r = (await ev.listarInstancias()).map(resumoInstancia).find((i) => i.nome === inst.nome);
      if (r?.numero) mudanca.numero = r.numero;
      if (r?.nomePerfil) mudanca.nome_perfil = r.nomePerfil;
    } catch { /* opcional */ }
  }
  await gravar(db, inst.nome, dono, mudanca);
  if (novo === "conectado") await dispararHistorico(db, inst.nome, dono);
  return { estado, conectada: novo === "conectado" };
}

async function reconectar(db: Db, dono: Dono) {
  const ev = await Evolution.doCofre(db);
  const inst = await exigirInstancia(db, dono);
  await ev.logout(inst.nome).catch((e) => console.warn(`[${FUNCAO}] logout`, mensagemDeErro(e)));
  await new Promise((r) => setTimeout(r, 1500));
  const r = await ev.conectar(inst.nome);
  await gravar(db, inst.nome, dono, { status: r.base64 ? "aguardando_leitura" : "conectando", qr_base64: r.base64 ?? null, qr_atualizado_em: r.base64 ? agora() : null, codigo_pareamento: r.pairingCode ?? null, conectado_em: null });
  return { conectada: false, qr_renovado: !!r.base64 };
}

async function desconectar(db: Db, dono: Dono) {
  const ev = await Evolution.doCofre(db);
  const inst = await exigirInstancia(db, dono);
  await ev.logout(inst.nome).catch((e) => console.warn(`[${FUNCAO}] logout`, mensagemDeErro(e)));
  await ev.apagar(inst.nome).catch((e) => console.warn(`[${FUNCAO}] delete`, mensagemDeErro(e)));
  await gravar(db, inst.nome, dono, { status: "desconectado", qr_base64: null, codigo_pareamento: null, conectado_em: null });
  await registrarEvento(db, null, "whatsapp_desconectado", `Instância ${inst.nome} desconectada pelo app`, { vendedor_id: dono.vendedor?.id ?? null });
  return { conectada: false };
}

// ---------------------------------------------------------------------------
// apoio
// ---------------------------------------------------------------------------

function agora(): string { return new Date().toISOString(); }

function mapearEstado(estado: string): StatusInstancia {
  switch (estado) {
    case "open": case "connected": return "conectado";
    case "connecting": return "conectando";
    default: return "desconectado";
  }
}

async function urlWebhook(db: Db): Promise<string> {
  return `${Deno.env.get("SUPABASE_URL")}/functions/v1/whatsapp-entrada?token=${encodeURIComponent(await tokenInterno(db))}`;
}

/** Nome da instância na Evolution: a loja usa o slug do nome dela; o vendedor, `vendedor-<slug>`. */
function nomeDaInstancia(nomeLoja: string, dono: Dono): string {
  if (dono.vendedor) return `vendedor-${slug(dono.vendedor.nome) || dono.vendedor.id.slice(0, 8)}`;
  return slug(nomeLoja) || "loja";
}

async function resolverDono(db: Db, vendedorId?: string): Promise<Dono> {
  if (!vendedorId) return { vendedor: null };
  const { data, error } = await db.from("vendedores").select("id, nome, telefone, ativo").eq("id", vendedorId).maybeSingle();
  if (error) throw new Error("vendedores: " + error.message);
  if (!data) throw new Error("Vendedor não encontrado. Cadastre em Configurações › Equipe.");
  return { vendedor: data as Vendedor };
}

/**
 * A loja tem uma instância (a mais recente sem vendedor); cada vendedor tem no máximo uma.
 * Antes da migration 0008 a coluna vendedor_id não existe: a consulta da loja cai na forma antiga.
 */
async function instanciaAtual(db: Db, dono: Dono): Promise<Instancia | null> {
  if (dono.vendedor) {
    const { data, error } = await db.from("whatsapp_instancias").select("*").eq("vendedor_id", dono.vendedor.id).order("criado_em", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error("whatsapp_instancias: " + error.message);
    return (data as Instancia | null) ?? null;
  }
  const { data, error } = await db.from("whatsapp_instancias").select("*").is("vendedor_id", null).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (!error) return (data as Instancia | null) ?? null;
  if (error.code !== "42703" && !/vendedor_id/.test(error.message ?? "")) throw new Error("whatsapp_instancias: " + error.message);
  const { data: antiga, error: eAntiga } = await db.from("whatsapp_instancias").select("*").order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (eAntiga) throw new Error("whatsapp_instancias: " + eAntiga.message);
  return (antiga as Instancia | null) ?? null;
}

async function exigirInstancia(db: Db, dono: Dono): Promise<Instancia> {
  const inst = await instanciaAtual(db, dono);
  if (!inst) throw new Error(dono.vendedor ? `O WhatsApp de ${dono.vendedor.nome} ainda não foi criado. Clique em Conectar.` : "Nenhuma instância criada ainda. Clique em Conectar WhatsApp.");
  return inst;
}

async function gravar(db: Db, nome: string, dono: Dono, campos: Partial<Instancia>): Promise<void> {
  const linha: Record<string, unknown> = { nome, ultimo_evento_em: agora(), ...campos };
  if (dono.vendedor) linha.vendedor_id = dono.vendedor.id;
  const { error } = await db.from("whatsapp_instancias").upsert(linha, { onConflict: "nome" });
  if (error) throw new Error("gravar instância: " + error.message);
}

/** Ao conectar pela primeira vez, importa as conversas das últimas 24 h (uma vez só). Só a instância da loja. */
async function dispararHistorico(db: Db, nome: string, dono: Dono): Promise<void> {
  if (dono.vendedor) return;
  const inst = await instanciaAtual(db, dono);
  if (!inst || inst.nome !== nome || inst.historico_importado) return;
  await chamarFuncao(db, "historico-importar", { instancia: nome }, false);
}
