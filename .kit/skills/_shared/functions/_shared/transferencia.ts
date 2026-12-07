// SDR Kit · transferência para vendedor: gatilhos pré-estabelecidos, rodízio de vendedores, briefing gerado pela IA,
// aviso ao cliente e primeira mensagem saindo do número do próprio vendedor quando ele tem instância conectada.
// Tudo aqui tolera a etapa 7 ausente (tabelas não criadas): avaliarGatilhos devolve null e transferir cai no modo
// antigo (só marca atendimento_humano), para agente, análise e entrada não quebrarem em lojas nas etapas 3 a 6.
import type { Configuracoes, Db, Lead } from "./db.ts";
import { registrarEvento } from "./db.ts";
import { chamarFuncao } from "./ambiente.ts";
import { chatJson } from "./ia.ts";
import { formatarTelefone, normalizarTelefone, primeiroNome, truncar } from "./texto.ts";

export type TipoGatilho = "pediu_humano" | "sentimento" | "quente_com_objecao" | "problema_pos_venda" | "valor_alto" | "erro_ferramenta" | "manual";
export type StatusTransferencia = "aberta" | "assumida" | "devolvida" | "encerrada";
export type OrigemTransferencia = "agente" | "analise" | "manual" | "entrada";

export interface Gatilho { id: string; nome: string; descricao: string | null; tipo: TipoGatilho; parametros: Record<string, unknown>; ativo: boolean; ordem: number }
export interface Vendedor { id: string; nome: string; telefone: string; ativo: boolean; recebe_briefing: boolean; ordem: number }
export interface Transferencia {
  id: string; lead_id: string; vendedor_id: string | null; gatilho_id: string | null; motivo: string | null; briefing: string | null;
  status: StatusTransferencia; aviso_cliente_enviado_em: string | null; briefing_enviado_em: string | null;
  criado_em: string; assumida_em: string | null; encerrada_em: string | null; atualizado_em: string;
}
export interface InstanciaVendedor { id: string; nome: string; numero: string | null; status: string }

export interface Sinais {
  analise?: { sentimento?: string | null; objecao?: string | null; temperatura?: string | null; valor_potencial?: number | null };
  texto_cliente?: string;
  erros_ferramenta?: number;
  pedido_pago?: boolean;
  /** Restringe a avaliação a estes tipos (ex.: whatsapp-entrada só olha texto). */
  apenas?: TipoGatilho[];
}

export interface Briefing { titulo: string; o_que_quer: string; situacao: string; proxima_acao: string; tom_sugerido: string; alertas: string[]; saudacao_cliente: string }

export interface OpcoesTransferir {
  gatilho_id?: string | null;
  tipo?: TipoGatilho;
  motivo: string;
  vendedor_id?: string | null;
  origem: OrigemTransferencia;
  /** Simulador: nada sai pelo WhatsApp; briefing e aviso ficam só no banco e na linha do tempo. */
  simulador?: boolean;
  /**
   * Quem avisa o cliente. `true` (análise, manual, entrada): esta função manda o aviso pelo número da loja e a saudação
   * pelo número do vendedor. `false` (agente): o modelo diz o aviso na própria resposta; o agente-sdr chama
   * `concluirAvisoAoCliente` depois de enviar, para a saudação do vendedor sair na ordem certa.
   */
  avisar_cliente?: boolean;
}

export interface ResultadoTransferir {
  transferencia: Transferencia | null;
  vendedor: Vendedor | null;
  instancia_vendedor: InstanciaVendedor | null;
  gatilho: Gatilho | null;
  /** O que o cliente deve ouvir da loja (uma frase). */
  texto_para_cliente: string;
  briefing: Briefing | null;
  nova: boolean;
  briefing_enviado: boolean;
  aviso_enviado: boolean;
}

const MENSAGENS_NO_BRIEFING = 12;
const LINHA_MAX = 160;
const ETAPAS_PAGAS = new Set(["pago", "enviado"]);

/* ── a etapa 7 está aplicada? (mesma política de temTabelaPedidos: positivo permanente, negativo 5 min) ── */
let cacheEquipe: { existe: boolean; em: number } | null = null;
const TTL_NEGATIVO_MS = 5 * 60_000;

export async function temTabelaTransferencias(db: Db): Promise<boolean> {
  if (cacheEquipe && (cacheEquipe.existe || Date.now() - cacheEquipe.em < TTL_NEGATIVO_MS)) return cacheEquipe.existe;
  const { error } = await db.from("transferencias").select("id").limit(1);
  if (!error) { cacheEquipe = { existe: true, em: Date.now() }; return true; }
  const ausente = error.code === "42P01" || error.code === "PGRST205" || /does not exist|could not find the table/i.test(error.message ?? "");
  if (ausente) cacheEquipe = { existe: false, em: Date.now() };
  else console.error("temTabelaTransferencias: erro inesperado, tratando como ausente sem cachear", error.message);
  return false;
}

/** O agente atende este lead agora? (ligado, e fora do modo de teste ou no telefone de teste). */
export function agenteAtendeLead(cfg: Configuracoes, lead: Lead): boolean {
  if (!cfg.agente_ativo) return false;
  if (!cfg.modo_teste) return true;
  const teste = cfg.telefone_teste ? normalizarTelefone(cfg.telefone_teste) : null;
  return !!teste && teste === normalizarTelefone(lead.telefone);
}

/* ── texto ── */
function semAcento(s: string): string {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function contemPalavra(texto: string, palavra: string): boolean {
  const t = semAcento(texto); const p = semAcento(palavra);
  if (!t || !p) return false;
  const esc = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(t);
}

function lista(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : [];
}

function numeroDe(v: unknown, padrao: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : padrao;
}

function nomeDoLead(lead: Lead): string {
  return (lead.nome ?? lead.nome_whatsapp ?? "").trim() || `Cliente ${formatarTelefone(lead.telefone)}`;
}

/* ── leitura ── */
export async function gatilhosAtivos(db: Db): Promise<Gatilho[]> {
  const { data, error } = await db.from("gatilhos_transferencia").select("*").eq("ativo", true).order("ordem");
  if (error) throw new Error("gatilhos_transferencia: " + error.message);
  return (data ?? []) as Gatilho[];
}

export async function transferenciaViva(db: Db, leadId: string): Promise<Transferencia | null> {
  const { data, error } = await db.from("transferencias").select("*").eq("lead_id", leadId).in("status", ["aberta", "assumida"]).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("transferencias: " + error.message);
  return (data as Transferencia | null) ?? null;
}

export async function vendedorPorId(db: Db, id: string | null | undefined): Promise<Vendedor | null> {
  if (!id) return null;
  const { data } = await db.from("vendedores").select("*").eq("id", id).maybeSingle();
  return (data as Vendedor | null) ?? null;
}

/** Instância própria do vendedor, só se estiver conectada. */
export async function instanciaDoVendedor(db: Db, vendedorId: string | null | undefined): Promise<InstanciaVendedor | null> {
  if (!vendedorId) return null;
  const { data, error } = await db.from("whatsapp_instancias").select("id, nome, numero, status").eq("vendedor_id", vendedorId).eq("status", "conectado").limit(1).maybeSingle();
  if (error) { console.warn("instanciaDoVendedor", error.message); return null; }
  return (data as InstanciaVendedor | null) ?? null;
}

async function proximoVendedor(db: Db): Promise<Vendedor | null> {
  const { data, error } = await db.rpc("proximo_vendedor");
  if (error) { console.warn("proximo_vendedor", error.message); return null; }
  return await vendedorPorId(db, (data as string | null) ?? null);
}

async function gatilhoPor(db: Db, o: { gatilho_id?: string | null; tipo?: TipoGatilho }): Promise<Gatilho | null> {
  if (o.gatilho_id) {
    const { data } = await db.from("gatilhos_transferencia").select("*").eq("id", o.gatilho_id).maybeSingle();
    if (data) return data as Gatilho;
  }
  if (o.tipo) {
    const { data } = await db.from("gatilhos_transferencia").select("*").eq("tipo", o.tipo).order("ordem").limit(1).maybeSingle();
    if (data) return data as Gatilho;
  }
  return null;
}

/* ── avaliação ── */
/**
 * Primeiro gatilho ativo que casa com os sinais, ou null. Não dispara se o lead já está com uma pessoa
 * (atendimento_humano) ou tem transferência viva. Cada tipo só é avaliado se o sinal correspondente veio.
 */
export async function avaliarGatilhos(db: Db, _cfg: Configuracoes, lead: Lead, sinais: Sinais): Promise<{ gatilho: Gatilho; motivo: string } | null> {
  if (lead.atendimento_humano) return null;
  if (!(await temTabelaTransferencias(db))) return null;
  if (await transferenciaViva(db, lead.id)) return null;

  const gatilhos = await gatilhosAtivos(db);
  const texto = (sinais.texto_cliente ?? "").trim();
  const a = sinais.analise ?? {};
  const pago = sinais.pedido_pago === true || ETAPAS_PAGAS.has(lead.etapa);
  const permitido = (t: TipoGatilho) => !sinais.apenas || sinais.apenas.includes(t);

  for (const g of gatilhos) {
    if (!permitido(g.tipo)) continue;
    const p = g.parametros ?? {};
    switch (g.tipo) {
      case "pediu_humano": {
        if (!texto) break;
        const achou = lista(p.palavras).find((w) => contemPalavra(texto, w));
        if (achou) return { gatilho: g, motivo: `Cliente pediu uma pessoa ("${truncar(texto, 80)}")` };
        break;
      }
      case "sentimento": {
        if (!a.sentimento) break;
        if (lista(p.sentimentos).includes(a.sentimento)) return { gatilho: g, motivo: `Cliente ${a.sentimento} na conversa` };
        break;
      }
      case "quente_com_objecao": {
        if (!a.temperatura || !a.objecao) break;
        if (a.temperatura === "quente" && a.objecao !== "nenhuma" && lista(p.objecoes).includes(a.objecao)) {
          return { gatilho: g, motivo: `Lead quente travado em ${a.objecao}` };
        }
        break;
      }
      case "problema_pos_venda": {
        if (!texto || !pago) break;
        const achou = lista(p.palavras).find((w) => contemPalavra(texto, w));
        if (achou) return { gatilho: g, motivo: `Problema depois do pagamento ("${truncar(texto, 80)}")` };
        break;
      }
      case "valor_alto": {
        const valor = a.valor_potencial ?? null;
        if (valor == null) break;
        const minimo = numeroDe(p.valor_minimo, 500);
        if (valor >= minimo) return { gatilho: g, motivo: `Compra estimada em ${reais(valor)} (acima de ${reais(minimo)})` };
        break;
      }
      case "erro_ferramenta": {
        const n = sinais.erros_ferramenta ?? 0;
        const falhas = Math.max(1, Math.floor(numeroDe(p.falhas, 2)));
        if (n >= falhas) return { gatilho: g, motivo: `A atendente virtual falhou ${n} vez(es) ao consultar ferramentas na mesma resposta` };
        break;
      }
      case "manual": break; // só pela tela
    }
  }
  return null;
}

function reais(v: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isFinite(v) ? v : 0).replace(/ /g, " ");
}

/* ── briefing ── */
interface MensagemCurta { direcao: "entrada" | "saida"; conteudo: string; autor: string; criado_em: string }

async function ultimasMensagens(db: Db, leadId: string): Promise<MensagemCurta[]> {
  const { data } = await db.from("mensagens").select("direcao, conteudo, autor, criado_em").eq("lead_id", leadId).order("criado_em", { ascending: false }).limit(MENSAGENS_NO_BRIEFING);
  return ((data ?? []) as MensagemCurta[]).filter((m) => (m.conteudo ?? "").trim()).reverse();
}

function transcrever(msgs: MensagemCurta[], fuso: string): string {
  const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const rotulo = (m: MensagemCurta) => m.direcao === "entrada" ? "cliente" : m.autor === "humano" ? "atendente" : m.autor === "regua" ? "automática" : m.autor === "sistema" ? "sistema" : "agente";
  return msgs.map((m) => `[${rotulo(m)} ${fmt.format(new Date(m.criado_em))}] ${truncar((m.conteudo ?? "").replace(/\s+/g, " ").trim(), 300)}`).join("\n");
}

function fichaDoLead(lead: Lead): string {
  return [
    `Nome: ${nomeDoLead(lead)}`,
    `Telefone: ${formatarTelefone(lead.telefone)}`,
    `Cidade: ${lead.cidade ?? "não informada"}`,
    `Etapa: ${lead.etapa} · Temperatura: ${lead.temperatura} (score ${lead.score})`,
    `Produto de interesse: ${lead.produto_interesse ?? "não definido"}`,
    lead.valor_potencial != null ? `Valor potencial: ${reais(Number(lead.valor_potencial))}` : null,
    lead.sentimento ? `Sentimento: ${lead.sentimento}` : null,
    lead.objecao && lead.objecao !== "nenhuma" ? `Objeção: ${lead.objecao}` : null,
    lead.resumo_ia ? `Resumo da IA: ${lead.resumo_ia}` : null,
    lead.proxima_acao ? `Próxima ação sugerida: ${lead.proxima_acao}` : null,
  ].filter(Boolean).join("\n");
}

function briefingSemIa(cfg: Configuracoes, lead: Lead, vendedor: Vendedor | null, motivo: string): Briefing {
  const nome = primeiroNome(lead.nome ?? lead.nome_whatsapp) || "tudo bem";
  const quem = vendedor ? `o ${primeiroNome(vendedor.nome)}` : "uma pessoa";
  return {
    titulo: truncar(motivo, 80),
    o_que_quer: lead.produto_interesse ? `Interesse em ${lead.produto_interesse}` : "Ainda não definido na ficha",
    situacao: lead.resumo_ia ?? "Sem resumo da conversa ainda; leia as últimas mensagens.",
    proxima_acao: lead.proxima_acao ?? "Ler a conversa e responder ao cliente.",
    tom_sugerido: lead.sentimento === "frustrado" || lead.sentimento === "negativo" ? "Acolhedor, sem se defender; resolva primeiro." : "Direto e simpático.",
    alertas: [],
    saudacao_cliente: `Oi ${nome}, aqui é ${quem} da ${cfg.nome_loja}. Vou continuar seu atendimento por aqui, pode me chamar.`,
  };
}

function normalizarBriefing(bruto: Record<string, unknown>, fallback: Briefing): Briefing {
  const t = (k: keyof Briefing, max = LINHA_MAX) => {
    const v = bruto[k];
    const s = typeof v === "string" ? v.replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim() : "";
    return s ? truncar(s, max) : (fallback[k] as string);
  };
  const alertas = Array.isArray(bruto.alertas) ? bruto.alertas.map((x) => String(x ?? "").trim()).filter(Boolean).slice(0, 3).map((x) => truncar(x, 80)) : [];
  return {
    titulo: t("titulo", 80), o_que_quer: t("o_que_quer"), situacao: t("situacao"), proxima_acao: t("proxima_acao"),
    tom_sugerido: t("tom_sugerido", 100), alertas, saudacao_cliente: t("saudacao_cliente", 220),
  };
}

/** Pede ao modelo o briefing em JSON; se o modelo falhar, monta um a partir da ficha (a transferência nunca espera a IA). */
export async function gerarBriefing(db: Db, cfg: Configuracoes, lead: Lead, vendedor: Vendedor | null, gatilho: Gatilho | null, motivo: string): Promise<Briefing> {
  const fallback = briefingSemIa(cfg, lead, vendedor, motivo);
  try {
    const msgs = await ultimasMensagens(db, lead.id);
    const vendedorNome = vendedor ? primeiroNome(vendedor.nome) : "o vendedor";
    const clienteNome = primeiroNome(lead.nome ?? lead.nome_whatsapp) || "tudo bem";
    const bruto = await chatJson<Record<string, unknown>>(db, {
      modelo: cfg.modelo_ia,
      temperatura: 0.2,
      maxTokens: 500,
      mensagens: [
        { role: "system", content: `Você prepara a passagem de bastão de uma conversa de WhatsApp da loja ${cfg.nome_loja} para um vendedor humano. Devolva APENAS um JSON com o formato exato:
{
  "titulo": "até 8 palavras que resumem o caso",
  "o_que_quer": "o que o cliente quer, em uma frase",
  "situacao": "onde a conversa parou e o que já foi dito, em uma frase",
  "proxima_acao": "a primeira coisa que o vendedor deve fazer, em uma frase, imperativa",
  "tom_sugerido": "como falar com este cliente, em poucas palavras",
  "alertas": ["até 3 avisos curtos, ex.: cliente irritado, pedido pago sem rastreio; lista vazia se não houver"],
  "saudacao_cliente": "a primeira mensagem que ${vendedorNome} manda ao cliente pelo próprio WhatsApp, começando com 'Oi ${clienteNome}, aqui é ${vendedorNome} da ${cfg.nome_loja}, vi que você ...', 1 ou 2 frases, sem prometer o que não está na conversa"
}
Regras: português, frases curtas (até 140 caracteres cada), sem markdown, sem emoji, só com o que está na ficha e na conversa. Não invente preço, prazo ou pedido.` },
        { role: "user", content: `Motivo da transferência: ${motivo}${gatilho ? ` (gatilho: ${gatilho.nome})` : ""}\n\nFicha\n${fichaDoLead(lead)}\n\nÚltimas mensagens (da mais antiga para a mais recente)\n${msgs.length ? transcrever(msgs, cfg.fuso) : "(sem mensagens)"}` },
      ],
    });
    return normalizarBriefing(bruto, fallback);
  } catch (e) {
    console.warn("[transferencia] briefing sem IA:", e instanceof Error ? e.message : String(e));
    return fallback;
  }
}

/** Texto do briefing para o WhatsApp do vendedor: sem markdown, no máximo 10 linhas. */
export function renderizarBriefing(cfg: Configuracoes, lead: Lead, motivo: string, b: Briefing): string {
  const linhas = [
    `🔔 Transferência · ${cfg.nome_loja}`,
    `${nomeDoLead(lead)} · ${formatarTelefone(lead.telefone)}`,
    `Motivo: ${motivo}`,
    `Quer: ${b.o_que_quer}`,
    `Situação: ${b.situacao}`,
    `Faça: ${b.proxima_acao}`,
    `Tom: ${b.tom_sugerido}`,
  ];
  if (b.alertas.length) linhas.push(`Alertas: ${b.alertas.join("; ")}`);
  const url = (cfg.url_app ?? "").trim().replace(/\/+$/, "");
  if (url) linhas.push(`Abrir: ${url}/conversas?lead=${lead.id}`);
  return linhas.slice(0, 10).join("\n");
}

/* ── envio ── */
async function enviar(db: Db, corpo: Record<string, unknown>): Promise<{ enviado: boolean; detalhe: Record<string, unknown> }> {
  try {
    const r = await chamarFuncao(db, "whatsapp-envio", corpo, true);
    const txt = r ? await r.text().catch(() => "") : "";
    let j: Record<string, unknown> = {};
    try { j = JSON.parse(txt); } catch { j = { bruto: txt.slice(0, 200) }; }
    return { enviado: !!r?.ok && j.enviado === true, detalhe: j };
  } catch (e) {
    return { enviado: false, detalhe: { erro: e instanceof Error ? e.message : String(e) } };
  }
}

/** Manda o briefing ao vendedor pelo número da loja. Marca briefing_enviado_em quando sai. */
export async function enviarBriefingAoVendedor(db: Db, t: Transferencia, vendedor: Vendedor | null, texto: string, simulador = false): Promise<boolean> {
  if (!vendedor || !vendedor.recebe_briefing || !vendedor.telefone || simulador) return false;
  const r = await enviar(db, { telefone: vendedor.telefone, texto, autor: "sistema" });
  if (!r.enviado) {
    await registrarEvento(db, t.lead_id, "erro", `Briefing não chegou ao vendedor ${vendedor.nome}: ${truncar(String(r.detalhe.erro ?? r.detalhe.motivo ?? "sem detalhe"), 160)}`, { transferencia_id: t.id, vendedor_id: vendedor.id, detalhe: r.detalhe });
    return false;
  }
  await db.from("transferencias").update({ briefing_enviado_em: new Date().toISOString() }).eq("id", t.id);
  return true;
}

/** Frase que a loja diz ao cliente na hora da transferência. */
export function textoParaCliente(cfg: Configuracoes, vendedor: Vendedor | null, inst: InstanciaVendedor | null): string {
  if (vendedor && inst?.numero) return `O ${primeiroNome(vendedor.nome)} vai continuar com você e te chama pelo número ${formatarTelefone(inst.numero)}.`;
  return `Uma pessoa da ${cfg.nome_loja} vai continuar com você por aqui.`;
}

/**
 * Avisa o cliente: (a) pelo número da loja, se `avisoLoja`; (b) pelo número do vendedor, a saudação, se ele tem
 * instância conectada. Marca aviso_cliente_enviado_em. No simulador só marca.
 */
export async function avisarCliente(db: Db, cfg: Configuracoes, lead: Lead, t: Transferencia, vendedor: Vendedor | null, saudacaoIa: string | null, o: { avisoLoja: boolean; simulador?: boolean }): Promise<{ aviso: string; enviado: boolean }> {
  const inst = await instanciaDoVendedor(db, vendedor?.id);
  const aviso = textoParaCliente(cfg, vendedor, inst);
  let enviado = false;
  if (!o.simulador) {
    if (o.avisoLoja) {
      const r = await enviar(db, { lead_id: lead.id, texto: aviso, autor: "sistema" });
      enviado = r.enviado;
    }
    if (vendedor && inst) {
      const saudacao = saudacaoIa ?? briefingSemIa(cfg, lead, vendedor, "").saudacao_cliente;
      const r = await enviar(db, { lead_id: lead.id, texto: saudacao, autor: "humano", instancia_vendedor_id: vendedor.id });
      if (!r.enviado) await registrarEvento(db, lead.id, "erro", `Saudação do vendedor ${vendedor.nome} não saiu: ${truncar(String(r.detalhe.erro ?? r.detalhe.motivo ?? "sem detalhe"), 160)}`, { transferencia_id: t.id, detalhe: r.detalhe });
      enviado = enviado || r.enviado;
    }
  }
  if (enviado || o.simulador || !o.avisoLoja) {
    await db.from("transferencias").update({ aviso_cliente_enviado_em: new Date().toISOString() }).eq("id", t.id).is("aviso_cliente_enviado_em", null);
  }
  return { aviso, enviado };
}

/**
 * Chamada pelo agente-sdr depois de a resposta (que contém o aviso) sair: marca o aviso e manda a saudação
 * pelo número do vendedor, para ela chegar DEPOIS do aviso da loja.
 */
export async function concluirAvisoAoCliente(db: Db, cfg: Configuracoes, lead: Lead, simulador = false): Promise<void> {
  if (!(await temTabelaTransferencias(db))) return;
  const t = await transferenciaViva(db, lead.id);
  if (!t || t.aviso_cliente_enviado_em) return;
  const vendedor = await vendedorPorId(db, t.vendedor_id);
  await avisarCliente(db, cfg, lead, t, vendedor, await saudacaoGravada(db, t), { avisoLoja: false, simulador });
}

/** A saudação escrita pela IA fica no evento `transferido_humano` (dados.briefing_json.saudacao_cliente). */
async function saudacaoGravada(db: Db, t: Transferencia): Promise<string | null> {
  const { data } = await db.from("lead_eventos").select("dados").eq("lead_id", t.lead_id).eq("tipo", "transferido_humano").order("criado_em", { ascending: false }).limit(3);
  for (const e of (data ?? []) as Array<{ dados: Record<string, unknown> }>) {
    if (e.dados?.transferencia_id !== t.id) continue;
    const b = e.dados?.briefing_json as Partial<Briefing> | undefined;
    return typeof b?.saudacao_cliente === "string" && b.saudacao_cliente.trim() ? b.saudacao_cliente : null;
  }
  return null;
}

/** Lead cuja última mensagem veio do simulador: nada sai pelo WhatsApp para ele. */
export async function leadEhSimulado(db: Db, leadId: string): Promise<boolean> {
  const { data } = await db.from("mensagens").select("origem").eq("lead_id", leadId).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  return (data as { origem?: string } | null)?.origem === "simulador";
}

/* ── transferir ── */
/** Modo antigo (etapa 7 não aplicada): só pausa o agente e registra o evento. */
async function transferirSemEquipe(db: Db, cfg: Configuracoes, lead: Lead, o: OpcoesTransferir): Promise<ResultadoTransferir> {
  const { error } = await db.from("leads").update({ atendimento_humano: true }).eq("id", lead.id);
  if (error) throw new Error("não consegui marcar a transferência: " + error.message);
  await registrarEvento(db, lead.id, "transferido_humano", "Transferido para atendimento humano: " + o.motivo, { motivo: o.motivo, origem: o.origem, simulador: !!o.simulador, vendedor: null, gatilho: o.tipo ?? null });
  return { transferencia: null, vendedor: null, instancia_vendedor: null, gatilho: null, texto_para_cliente: textoParaCliente(cfg, null, null), briefing: null, nova: true, briefing_enviado: false, aviso_enviado: false };
}

/**
 * Cria a transferência (idempotente: lead com transferência viva devolve a existente, sem reenviar nada),
 * marca o lead como do vendedor (informado ou pelo rodízio), gera e grava o briefing, manda ao vendedor
 * pelo número da loja e avisa o cliente conforme `avisar_cliente`. Registra `transferido_humano`.
 */
export async function transferir(db: Db, cfg: Configuracoes, lead: Lead, o: OpcoesTransferir): Promise<ResultadoTransferir> {
  const motivo = truncar((o.motivo ?? "").trim() || "transferência para uma pessoa da loja", 200);
  if (!(await temTabelaTransferencias(db))) return await transferirSemEquipe(db, cfg, lead, { ...o, motivo });

  // já está com alguém: não duplica, não reenvia
  const existente = await transferenciaViva(db, lead.id);
  if (existente) {
    const vendedor = await vendedorPorId(db, existente.vendedor_id);
    const inst = await instanciaDoVendedor(db, vendedor?.id);
    if (!lead.atendimento_humano) await db.from("leads").update({ atendimento_humano: true, vendedor_id: existente.vendedor_id }).eq("id", lead.id);
    return { transferencia: existente, vendedor, instancia_vendedor: inst, gatilho: await gatilhoPor(db, { gatilho_id: existente.gatilho_id }), texto_para_cliente: textoParaCliente(cfg, vendedor, inst), briefing: null, nova: false, briefing_enviado: !!existente.briefing_enviado_em, aviso_enviado: !!existente.aviso_cliente_enviado_em };
  }

  const gatilho = await gatilhoPor(db, { gatilho_id: o.gatilho_id, tipo: o.tipo });
  const vendedor = (await vendedorPorId(db, o.vendedor_id)) ?? (await proximoVendedor(db));

  let t: Transferencia;
  {
    const { data, error } = await db.from("transferencias").insert({ lead_id: lead.id, vendedor_id: vendedor?.id ?? null, gatilho_id: gatilho?.id ?? null, motivo, status: "aberta" }).select("*").single();
    if (error) {
      // 23505 = outra rodada criou a transferência viva neste meio-tempo
      if (error.code === "23505") return await transferir(db, cfg, lead, o);
      throw new Error("não consegui criar a transferência: " + error.message);
    }
    t = data as Transferencia;
  }

  const { error: eLead } = await db.from("leads").update({ atendimento_humano: true, vendedor_id: vendedor?.id ?? null }).eq("id", lead.id);
  if (eLead) throw new Error("não consegui marcar o lead como transferido: " + eLead.message);
  lead.atendimento_humano = true;
  lead.vendedor_id = vendedor?.id ?? null;

  const briefing = await gerarBriefing(db, cfg, lead, vendedor, gatilho, motivo);
  const texto = renderizarBriefing(cfg, lead, motivo, briefing);
  await db.from("transferencias").update({ briefing: texto }).eq("id", t.id);
  t = { ...t, briefing: texto };

  const briefingEnviado = await enviarBriefingAoVendedor(db, t, vendedor, texto, o.simulador);
  const inst = await instanciaDoVendedor(db, vendedor?.id);
  // avisar_cliente=false (agente): o modelo diz o aviso na resposta; a saudação do vendedor sai depois, em concluirAvisoAoCliente
  const aviso = (o.avisar_cliente ?? true)
    ? await avisarCliente(db, cfg, lead, t, vendedor, briefing.saudacao_cliente, { avisoLoja: true, simulador: o.simulador })
    : { aviso: textoParaCliente(cfg, vendedor, inst), enviado: false };

  await registrarEvento(db, lead.id, "transferido_humano", `Transferido para ${vendedor ? vendedor.nome : "uma pessoa da loja"}: ${motivo}`, {
    transferencia_id: t.id, vendedor: vendedor ? { id: vendedor.id, nome: vendedor.nome } : null, gatilho: gatilho ? { id: gatilho.id, nome: gatilho.nome, tipo: gatilho.tipo } : null,
    motivo, origem: o.origem, simulador: !!o.simulador, briefing: texto, briefing_json: briefing, briefing_enviado: briefingEnviado,
    aviso_cliente: aviso.aviso, aviso_enviado: aviso.enviado, instancia_vendedor: inst ? { nome: inst.nome, numero: inst.numero } : null,
  });
  if (!vendedor) await registrarEvento(db, lead.id, "erro", "Transferência sem vendedor: nenhum vendedor ativo cadastrado. Cadastre em Configurações › Equipe.", { transferencia_id: t.id });

  return { transferencia: t, vendedor, instancia_vendedor: inst, gatilho, texto_para_cliente: aviso.aviso, briefing, nova: true, briefing_enviado: briefingEnviado, aviso_enviado: aviso.enviado };
}
