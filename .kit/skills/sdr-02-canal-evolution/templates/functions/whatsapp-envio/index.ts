// whatsapp-envio · saída única de mensagens do kit (agente, régua, atendente e sistema). Aceita chamada interna ou
// usuário autenticado; respeita nao_contatar e modo de teste, limpa markdown, escolhe o canal por configuracoes.canal_ativo
// (Evolution aqui, Zernio delegando a zernio-envio), grava a mensagem em `mensagens` e mantém 1 envio/s por instância.
// Etapa 7: aceita {telefone, texto, autor} sem lead (aviso ao vendedor, sem gravar em mensagens) e `instancia_vendedor_id`
// (sai pelo número do vendedor se a instância dele estiver conectada; senão cai para a da loja e avisa `instancia_usada`).
// Com lead.vendedor_id e autor 'humano', a instância do vendedor é a padrão.
import { json, lerJson, mensagemDeErro, ping, preflight } from "../_shared/cors.ts";
import { configuracoes, dbServico, leadPorId, registrarEvento, type Configuracoes, type Db, type Lead } from "../_shared/db.ts";
import { chamarFuncao, exigirInternoOuUsuario } from "../_shared/ambiente.ts";
import { Evolution } from "../_shared/evolution.ts";
import { limparParaWhatsApp, normalizarTelefone } from "../_shared/texto.ts";

const FUNCAO = "whatsapp-envio";
const VERSAO = "20260907-1300";
const INTERVALO_ENVIO_MS = 1000;   // no máximo 1 mensagem por segundo por instância
const PRESENCA_MS = 2000;          // "digitando..." antes de mandar
const LINHAS_AGENTE = 4;           // agente e régua: resposta curta
const LINHAS_HUMANO = 40;          // atendente e sistema: sem cortar

type Autor = "agente" | "humano" | "regua" | "sistema";
type TipoEnvio = "texto" | "imagem" | "documento" | "video";
type InstanciaUsada = "loja" | "vendedor";
interface Corpo { lead_id?: string; telefone?: string; texto?: string; autor?: Autor; tipo?: TipoEnvio; midia_url?: string; legenda?: string; nome_arquivo?: string; instancia_vendedor_id?: string }
interface Instancia { id: string; nome: string; status: string; ultimo_envio_em: string | null; vendedor_id?: string | null }
interface Escolha { inst: Instancia; usada: InstanciaUsada; pedida: InstanciaUsada }

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const pg = ping(req, FUNCAO, VERSAO); if (pg) return pg;

  const db = dbServico();
  let corpo: Corpo = {};
  try {
    if (!(await exigirInternoOuUsuario(req, db))) return json({ enviado: false, erro: "não autorizado" }, 401);
    corpo = await lerJson<Corpo>(req);
    const autor: Autor = corpo.autor ?? "sistema";
    if (!corpo.lead_id && !corpo.telefone) return json({ enviado: false, erro: "lead_id ou telefone obrigatório" }, 400);
    if (!corpo.texto?.trim() && !corpo.midia_url) return json({ enviado: false, erro: "texto ou midia_url obrigatório" }, 400);
    if (!["agente", "humano", "regua", "sistema"].includes(autor)) return json({ enviado: false, erro: "autor inválido" }, 400);

    const cfg = await configuracoes(db);
    if (!corpo.lead_id) return json(await enviarSemLead(db, cfg, { ...corpo, autor }));

    const lead = await leadPorId(db, corpo.lead_id);
    const bloqueio = motivoDeBloqueio(lead, cfg, autor);
    if (bloqueio) return json({ enviado: false, motivo: bloqueio });

    const texto = limparParaWhatsApp(corpo.texto ?? "", autor === "agente" || autor === "regua" ? LINHAS_AGENTE : LINHAS_HUMANO);
    const legenda = corpo.legenda ? limparParaWhatsApp(corpo.legenda, LINHAS_HUMANO) : undefined;

    // instância do vendedor (pedida ou padrão do lead com autor humano) tem prioridade sobre o canal da loja
    const escolha = await escolherInstancia(db, lead, autor, corpo.instancia_vendedor_id);
    let whatsappId: string | null;
    let canal: "whatsapp" | "zernio";
    if (cfg.canal_ativo === "zernio" && escolha?.usada !== "vendedor") {
      const z = await enviarPelaZernio(db, { ...corpo, texto, legenda, autor });
      if (!z.enviado) return json(z);
      if (z.mensagem_id) return json(z); // zernio-envio já gravou em mensagens
      whatsappId = (z.whatsapp_id ?? z.id ?? z.message_id ?? null) as string | null;
      canal = "zernio";
    } else {
      if (!escolha) throw new Error("WhatsApp não está conectado. Conecte em Configurações › WhatsApp.");
      whatsappId = (await enviarPelaEvolution(db, escolha.inst, lead.telefone, { ...corpo, texto, legenda, autor })).whatsapp_id;
      canal = "whatsapp";
    }

    const mensagemId = await gravarMensagem(db, lead, autor, canal, whatsappId, texto, corpo, legenda);
    if (autor === "agente") await db.from("leads").update({ ultima_resposta_agente_em: new Date().toISOString() }).eq("id", lead.id);
    return json({
      enviado: true, mensagem_id: mensagemId, whatsapp_id: whatsappId, canal: canal === "whatsapp" ? "evolution" : "zernio",
      instancia_usada: escolha?.usada ?? "loja", instancia: escolha?.inst.nome ?? null,
      ...(escolha && escolha.pedida !== escolha.usada ? { aviso: "instância do vendedor não está conectada; saiu pela da loja" } : {}),
    });
  } catch (e) {
    const erro = mensagemDeErro(e);
    console.error(`[${FUNCAO}]`, erro);
    if (corpo.lead_id) await registrarEvento(db, corpo.lead_id, "erro", `Envio WhatsApp falhou: ${erro}`, { autor: corpo.autor, funcao: FUNCAO }).catch(() => {});
    else await registrarEvento(db, null, "erro", `Envio WhatsApp (sem lead) falhou: ${erro}`, { autor: corpo.autor, telefone: corpo.telefone, funcao: FUNCAO }).catch(() => {});
    return json({ enviado: false, erro });
  }
});

/** Portão fica aqui, no despachante: nada automático sai para quem pediu para não receber, nem fora do telefone de teste. */
function motivoDeBloqueio(lead: Lead, cfg: Configuracoes, autor: Autor): string | null {
  if (lead.nao_contatar && autor !== "humano") return "nao_contatar";
  if (cfg.modo_teste && (autor === "agente" || autor === "regua")) {
    const teste = cfg.telefone_teste ? normalizarTelefone(cfg.telefone_teste) : null;
    if (!teste || teste !== lead.telefone) return "modo_teste";
  }
  return null;
}

// ---------------------------------------------------------------------------
// sem lead: aviso a alguém da loja (briefing ao vendedor). Não grava em mensagens; fica em lead_eventos.
// ---------------------------------------------------------------------------

async function enviarSemLead(db: Db, cfg: Configuracoes, c: Corpo & { autor: Autor }): Promise<Record<string, unknown>> {
  if (c.autor !== "sistema" && c.autor !== "humano") return { enviado: false, erro: "sem lead, só autor 'sistema' ou 'humano'" };
  const telefone = normalizarTelefone(c.telefone ?? "");
  if (!telefone) return { enviado: false, erro: "telefone inválido" };
  const texto = limparParaWhatsApp(c.texto ?? "", LINHAS_HUMANO);

  const escolha = await escolherInstancia(db, null, c.autor, c.instancia_vendedor_id);
  if (!escolha) {
    if (cfg.canal_ativo === "zernio") return { enviado: false, motivo: "canal_zernio_sem_instancia", erro: "aviso a vendedor exige uma instância Evolution conectada (número da loja)" };
    throw new Error("WhatsApp não está conectado. Conecte em Configurações › WhatsApp.");
  }
  const { whatsapp_id } = await enviarPelaEvolution(db, escolha.inst, telefone, { ...c, texto });
  await registrarEvento(db, null, "aviso_vendedor", `Aviso enviado para ${telefone} pelo número da loja`, { telefone, autor: c.autor, instancia: escolha.inst.nome, whatsapp_id, texto: texto.slice(0, 500) });
  return { enviado: true, whatsapp_id, canal: "evolution", instancia_usada: escolha.usada, instancia: escolha.inst.nome };
}

// ---------------------------------------------------------------------------
// canais
// ---------------------------------------------------------------------------

async function enviarPelaEvolution(db: Db, inst: Instancia, telefone: string, c: Corpo & { texto: string; autor: Autor }): Promise<{ whatsapp_id: string | null }> {
  const ev = await Evolution.doCofre(db);

  await respeitarRitmo(db, inst);
  await ev.presenca(inst.nome, telefone, PRESENCA_MS);

  let resposta: { key?: { id?: string } };
  if (c.midia_url) {
    const tipo = c.tipo === "documento" ? "document" : c.tipo === "video" ? "video" : "image";
    resposta = await ev.enviarMidia(inst.nome, telefone, c.midia_url, tipo, c.legenda ?? c.texto ?? undefined, c.nome_arquivo);
  } else {
    resposta = await ev.enviarTexto(inst.nome, telefone, c.texto);
  }
  return { whatsapp_id: resposta?.key?.id ?? null };
}

/** Canal oficial (Meta via Zernio): a função zernio-envio recebe o mesmo corpo e responde no mesmo formato. */
async function enviarPelaZernio(db: Db, c: Corpo & { texto: string; autor: Autor }): Promise<Record<string, unknown>> {
  const { instancia_vendedor_id: _ignorado, telefone: _tel, ...corpo } = c;
  const resp = await chamarFuncao(db, "zernio-envio", { ...corpo }, true);
  if (!resp) throw new Error("zernio-envio não respondeu");
  const txt = await resp.text();
  if (!resp.ok) throw new Error(`zernio-envio respondeu ${resp.status}: ${txt.slice(0, 300)}`);
  try { return { canal: "zernio", ...(JSON.parse(txt) as Record<string, unknown>) }; } catch { return { canal: "zernio", enviado: false, erro: "resposta ilegível de zernio-envio" }; }
}

// ---------------------------------------------------------------------------
// instâncias
// ---------------------------------------------------------------------------

/**
 * Qual instância usar: a do vendedor pedido (`instancia_vendedor_id`), a do vendedor dono do lead quando o autor é humano,
 * ou a da loja. Instância de vendedor só conta se estiver conectada; senão cai para a da loja e a resposta avisa.
 */
async function escolherInstancia(db: Db, lead: Lead | null, autor: Autor, vendedorPedido?: string): Promise<Escolha | null> {
  const vendedorId = vendedorPedido ?? (autor === "humano" ? lead?.vendedor_id ?? null : null);
  if (vendedorId) {
    const doVendedor = await instanciaDoVendedor(db, vendedorId);
    if (doVendedor) return { inst: doVendedor, usada: "vendedor", pedida: "vendedor" };
    const loja = await instanciaDaLoja(db);
    return loja ? { inst: loja, usada: "loja", pedida: "vendedor" } : null;
  }
  const loja = await instanciaDaLoja(db);
  return loja ? { inst: loja, usada: "loja", pedida: "loja" } : null;
}

const CAMPOS_INSTANCIA = "id, nome, status, ultimo_envio_em";

/** A instância da loja é a conectada sem vendedor. Antes da migration 0008 a coluna vendedor_id não existe: cai na consulta antiga. */
async function instanciaDaLoja(db: Db): Promise<Instancia | null> {
  const { data, error } = await db.from("whatsapp_instancias").select(CAMPOS_INSTANCIA).eq("status", "conectado").is("vendedor_id", null).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (!error) return (data as Instancia | null) ?? null;
  if (error.code !== "42703" && !/vendedor_id/.test(error.message ?? "")) throw new Error("whatsapp_instancias: " + error.message);
  const { data: antiga } = await db.from("whatsapp_instancias").select(CAMPOS_INSTANCIA).eq("status", "conectado").order("criado_em", { ascending: false }).limit(1).maybeSingle();
  return (antiga as Instancia | null) ?? null;
}

async function instanciaDoVendedor(db: Db, vendedorId: string): Promise<Instancia | null> {
  const { data, error } = await db.from("whatsapp_instancias").select(CAMPOS_INSTANCIA).eq("status", "conectado").eq("vendedor_id", vendedorId).limit(1).maybeSingle();
  if (error) { console.warn(`[${FUNCAO}] instância do vendedor:`, error.message); return null; }
  return (data as Instancia | null) ?? null;
}

/** Reserva o próximo espaço de envio da instância e espera até ele chegar. */
async function respeitarRitmo(db: Db, inst: Instancia): Promise<void> {
  const ultimo = inst.ultimo_envio_em ? new Date(inst.ultimo_envio_em).getTime() : 0;
  const proximo = Math.max(Date.now(), ultimo + INTERVALO_ENVIO_MS);
  const { error } = await db.from("whatsapp_instancias").update({ ultimo_envio_em: new Date(proximo).toISOString() }).eq("id", inst.id);
  if (error) console.warn(`[${FUNCAO}] ultimo_envio_em:`, error.message);
  const espera = proximo - Date.now();
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
}

async function gravarMensagem(db: Db, lead: Lead, autor: Autor, origem: "whatsapp" | "zernio", whatsappId: string | null, texto: string, c: Corpo, legenda?: string): Promise<string | null> {
  const linha = {
    lead_id: lead.id, direcao: "saida", autor, origem, processada: true,
    conteudo: c.midia_url ? `${rotulo(c.tipo)}${legenda ?? texto ? ` ${legenda ?? texto}` : ""}` : texto,
    tipo: c.midia_url ? (c.tipo ?? "imagem") : "texto",
    midia_url: c.midia_url ?? null,
    whatsapp_id: whatsappId,
  };
  const { data, error } = await db.from("mensagens").insert(linha).select("id").single();
  if (!error) return data.id as string;
  if (error.code !== "23505") throw new Error("gravar mensagem enviada: " + error.message);
  // O webhook (messages.upsert com fromMe) pode ter gravado esse whatsapp_id antes, como "humano":
  // corrige autoria e origem na linha que já existe em vez de duplicar.
  const { data: existente } = await db.from("mensagens").update({ autor, origem, conteudo: linha.conteudo, tipo: linha.tipo, midia_url: linha.midia_url, processada: true })
    .eq("whatsapp_id", whatsappId!).select("id").maybeSingle();
  return (existente?.id as string | undefined) ?? null;
}

function rotulo(tipo?: TipoEnvio): string {
  return tipo === "documento" ? "[documento]" : tipo === "video" ? "[vídeo]" : "[imagem]";
}
