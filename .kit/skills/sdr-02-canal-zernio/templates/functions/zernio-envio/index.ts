// zernio-envio · saída pelo canal oficial (Meta via Zernio). Interna: o whatsapp-envio delega para cá quando
// configuracoes.canal_ativo = 'zernio', com o MESMO corpo {lead_id, texto, autor, tipo?, midia_url?, legenda?, nome_arquivo?}.
//
// QUEM GRAVA EM `mensagens` É ESTA FUNÇÃO. O whatsapp-envio grava a linha quando o canal é a Evolution; quando delega para a
// Zernio, devolve a resposta daqui sem gravar (ele reconhece pelo `mensagem_id`). A linha sai igual à dele: direcao='saida',
// autor = o recebido, tipo/conteudo/midia_url no mesmo formato, whatsapp_id = wamid da Meta, e origem='zernio'.
//
// Regra da Meta que a Evolution não tem: texto livre só dentro de 24 h desde a última mensagem do cliente. Fora disso só
// sai template aprovado (`zernio_templates` com uso='regua' e aprovado=true), e o texto pedido fica no evento `template_usado`.
// Sem template aprovado: não envia e responde {enviado:false, motivo:'fora_da_janela_sem_template'} com evento `erro`.
import { json, lerJson, mensagemDeErro, ping, preflight } from "../_shared/cors.ts";
import { configuracoes, dbServico, leadPorId, registrarEvento, type Configuracoes, type Db, type Lead } from "../_shared/db.ts";
import { exigirInterno } from "../_shared/ambiente.ts";
import { limparParaWhatsApp, normalizarTelefone } from "../_shared/texto.ts";
import { Zernio, ZernioErro, type EnvioZernio } from "../_shared/zernio.ts";

const FUNCAO = "zernio-envio";
const VERSAO = "2026-09-07-1";
const JANELA_MS = 24 * 60 * 60 * 1000 - 10 * 60 * 1000; // 24 h com 10 min de folga para o relógio da Meta
const LINHAS_AGENTE = 4;   // agente e régua: resposta curta (mesmos limites do whatsapp-envio)
const LINHAS_HUMANO = 40;  // atendente e sistema: sem cortar

type Autor = "agente" | "humano" | "regua" | "sistema";
type TipoEnvio = "texto" | "imagem" | "documento" | "video";
interface Corpo { lead_id?: string; texto?: string; autor?: Autor; tipo?: TipoEnvio; midia_url?: string; legenda?: string; nome_arquivo?: string }
interface Envio { texto: string; legenda?: string; midia_url?: string; tipo?: TipoEnvio }
interface Template { id: string; nome: string; idioma: string; corpo: string; parametros: string[] | null }

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const pg = ping(req, FUNCAO, VERSAO); if (pg) return pg;

  const db = dbServico();
  let corpo: Corpo = {};
  try {
    if (!(await exigirInterno(req, db))) return json({ enviado: false, erro: "chamada interna apenas" }, 401);
    corpo = await lerJson<Corpo>(req);
    const autor: Autor = corpo.autor ?? "sistema";
    if (!corpo.lead_id) return json({ enviado: false, erro: "lead_id obrigatório" }, 400);
    if (!corpo.texto?.trim() && !corpo.midia_url) return json({ enviado: false, erro: "texto ou midia_url obrigatório" }, 400);
    if (!["agente", "humano", "regua", "sistema"].includes(autor)) return json({ enviado: false, erro: "autor inválido" }, 400);

    const lead = await leadPorId(db, corpo.lead_id);
    const cfg = await configuracoes(db);

    // o whatsapp-envio já barrou; repetir aqui custa nada e vale quando alguém chamar direto
    const bloqueio = motivoDeBloqueio(lead, cfg, autor);
    if (bloqueio) return json({ enviado: false, motivo: bloqueio });

    const envio: Envio = {
      texto: limparParaWhatsApp(corpo.texto ?? "", autor === "agente" || autor === "regua" ? LINHAS_AGENTE : LINHAS_HUMANO),
      legenda: corpo.legenda ? limparParaWhatsApp(corpo.legenda, LINHAS_HUMANO) : undefined,
      midia_url: corpo.midia_url, tipo: corpo.tipo,
    };
    const z = await Zernio.doCofre(db);

    const janelaAberta = await janelaDe24hAberta(db, lead.id);
    if (janelaAberta) {
      const r = await enviarNaConversa(z, lead, envio);
      if (r) return json(await gravarSaida(db, lead, autor, r, "texto", envio));
      // sem conversa na Zernio, ou a Meta fechou a janela antes do nosso relógio: cai no template
    }
    return json(await enviarPorTemplate(db, z, cfg, lead, autor, envio, janelaAberta ? "conversa_nao_encontrada" : "fora_da_janela"));
  } catch (e) {
    const erro = mensagemDeErro(e);
    console.error(`[${FUNCAO}]`, erro);
    if (corpo.lead_id) await registrarEvento(db, corpo.lead_id, "erro", `Envio pela Zernio falhou: ${erro}`, { autor: corpo.autor, funcao: FUNCAO, codigo: e instanceof ZernioErro ? e.codigo : null }).catch(() => {});
    return json({ enviado: false, erro });
  }
});

/** Portão igual ao do whatsapp-envio: nada automático sai para quem pediu para não receber, nem fora do telefone de teste. */
function motivoDeBloqueio(lead: Lead, cfg: Configuracoes, autor: Autor): string | null {
  if (lead.nao_contatar && autor !== "humano") return "nao_contatar";
  if (cfg.modo_teste && (autor === "agente" || autor === "regua")) {
    const teste = cfg.telefone_teste ? normalizarTelefone(cfg.telefone_teste) : null;
    if (!teste || teste !== lead.telefone) return "modo_teste";
  }
  return null;
}

/** Última mensagem do cliente que a Meta contou (entrada real pelo WhatsApp; simulador e histórico não contam). */
async function janelaDe24hAberta(db: Db, leadId: string): Promise<boolean> {
  const { data } = await db.from("mensagens").select("criado_em").eq("lead_id", leadId).eq("direcao", "entrada").in("origem", ["zernio", "whatsapp"])
    .order("criado_em", { ascending: false }).limit(1).maybeSingle();
  return !!data && Date.now() - new Date(data.criado_em as string).getTime() < JANELA_MS;
}

// ---------------------------------------------------------------------------
// dentro da janela: texto (ou mídia) na conversa
// ---------------------------------------------------------------------------

/** Usa o id guardado no lead; se a Zernio não o reconhecer, procura a conversa pelo telefone e tenta uma vez. */
async function enviarNaConversa(z: Zernio, lead: Lead, e: Envio): Promise<EnvioZernio | null> {
  let conversationId = lead.zernio_conversation_id ?? null;
  if (!conversationId) {
    const c = await z.conversaPorParticipante(lead.telefone);
    if (!c) return null;
    conversationId = c.conversationId;
  }
  const mandar = (id: string) => e.midia_url ? z.enviarMidia(id, e.midia_url, e.legenda ?? e.texto ?? undefined) : z.enviarTexto(id, e.texto);
  try {
    return await mandar(conversationId);
  } catch (err) {
    if (!(err instanceof ZernioErro)) throw err;
    if (err.foraDaJanela) return null;
    if (err.naoEncontrado) {
      const c = await z.conversaPorParticipante(lead.telefone);
      if (!c || c.conversationId === conversationId) return null;
      return await mandar(c.conversationId);
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// fora da janela: template aprovado da régua
// ---------------------------------------------------------------------------

async function enviarPorTemplate(db: Db, z: Zernio, cfg: Configuracoes, lead: Lead, autor: Autor, e: Envio, porque: string): Promise<Record<string, unknown>> {
  const { data } = await db.from("zernio_templates").select("id, nome, idioma, corpo, parametros").eq("uso", "regua").eq("aprovado", true)
    .order("atualizado_em", { ascending: false }).limit(1).maybeSingle();
  if (!data) {
    await registrarEvento(db, lead.id, "erro", "Fora da janela de 24 h e sem template aprovado para a régua. Cadastre um em zernio_templates (uso='regua', aprovado=true).", { autor, texto: e.texto, porque, funcao: FUNCAO });
    return { enviado: false, motivo: "fora_da_janela_sem_template", porque, canal: "zernio" };
  }
  const t = data as Template;
  const params = (t.parametros?.length ? t.parametros : ["nome_lead", "nome_loja"]).map((p) => valorDoParametro(p, lead, cfg));
  const r = await z.enviarTemplate(lead.telefone, t.nome, t.idioma, params);
  const corpo = params.reduce((acc, v, i) => acc.replaceAll(`{{${i + 1}}}`, v), t.corpo);
  await registrarEvento(db, lead.id, "template_usado", `Template ${t.nome} enviado no lugar do texto (${porque === "fora_da_janela" ? "fora da janela de 24 h" : "conversa não encontrada na Zernio"})`, {
    template: t.nome, idioma: t.idioma, parametros: params, texto_original: e.texto, midia_url: e.midia_url ?? null, autor, porque,
  });
  const gravado = await gravarSaida(db, lead, autor, r, "template", { texto: corpo });
  return { ...gravado, template: t.nome };
}

function valorDoParametro(nome: string, lead: Lead, cfg: Configuracoes): string {
  switch (nome) {
    case "nome_lead": return (lead.nome ?? lead.nome_whatsapp ?? "").trim().split(/\s+/)[0] || "tudo bem";
    case "nome_loja": return cfg.nome_loja;
    case "produto": return lead.produto_interesse ?? "nossos produtos";
    default: return nome; // texto literal
  }
}

// ---------------------------------------------------------------------------
// gravação (mesmo formato do gravarMensagem do whatsapp-envio, com origem='zernio')
// ---------------------------------------------------------------------------

async function gravarSaida(db: Db, lead: Lead, autor: Autor, r: EnvioZernio, via: "texto" | "template", e: Envio): Promise<Record<string, unknown>> {
  const linha = {
    lead_id: lead.id, direcao: "saida", autor, origem: "zernio", processada: true,
    conteudo: e.midia_url ? `${rotulo(e.tipo)}${(e.legenda ?? e.texto) ? ` ${e.legenda ?? e.texto}` : ""}` : e.texto,
    tipo: e.midia_url ? (e.tipo ?? "imagem") : "texto",
    midia_url: e.midia_url ?? null,
    whatsapp_id: r.messageId || null,
  };
  let mensagemId: string | null = null;
  const { data, error } = await db.from("mensagens").insert(linha).select("id").single();
  if (!error) mensagemId = data.id as string;
  else if (error.code === "23505" && linha.whatsapp_id) {
    // o mesmo wamid já estava gravado: corrige autoria e conteúdo na linha existente em vez de duplicar
    const { data: existente } = await db.from("mensagens").update({ autor, origem: "zernio", conteudo: linha.conteudo, tipo: linha.tipo, midia_url: linha.midia_url, processada: true })
      .eq("whatsapp_id", linha.whatsapp_id).select("id").maybeSingle();
    mensagemId = (existente?.id as string | undefined) ?? null;
  } else throw new Error("enviado, mas falhou ao gravar em mensagens: " + error.message);

  const mudanca: Record<string, unknown> = {};
  if (r.conversationId && r.conversationId !== lead.zernio_conversation_id) mudanca.zernio_conversation_id = r.conversationId;
  if (autor === "agente") mudanca.ultima_resposta_agente_em = new Date().toISOString();
  if (Object.keys(mudanca).length) await db.from("leads").update(mudanca).eq("id", lead.id);

  return { enviado: true, mensagem_id: mensagemId, whatsapp_id: r.messageId || null, canal: "zernio", via, conversation_id: r.conversationId || null };
}

function rotulo(tipo?: TipoEnvio): string {
  return tipo === "documento" ? "[documento]" : tipo === "video" ? "[vídeo]" : "[imagem]";
}
