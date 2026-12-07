// SDR Kit · cliente da Zernio (WhatsApp oficial pela Meta Cloud API, conectado por Embedded Signup).
// Chave e id da conta vêm do cofre (integração `zernio`: campos `chave` e `account_id`).
// O segredo de assinatura do webhook fica em `zernio:webhook_secret`, gravado por zernio-entrada?instalar=1.
// Referência literal da API (o que a doc confirma e o que é suposição): skills/sdr-02-canal-zernio/docs/zernio-api.md
import type { Db } from "./db.ts";
import { chave, chaveObrigatoria } from "./cofre.ts";

export const ZERNIO_BASE = "https://zernio.com/api/v1";

/** Eventos que o kit assina ao registrar o webhook. Status de entrega (sent/delivered/read) fica de fora: só gera ruído. */
export const EVENTOS_WEBHOOK_ZERNIO = [
  "message.received",
  "message.failed",
  "conversation.started",
  "whatsapp.template.status_updated",
  "account.disconnected",
];

export class ZernioErro extends Error {
  constructor(mensagem: string, public status: number, public codigo: string | null = null, public corpo: unknown = null) {
    super(mensagem);
    this.name = "ZernioErro";
  }
  /** A Meta fechou a janela de 24 h (131047 / 131026) ou a Zernio exige template (TEMPLATE_REQUIRED). */
  get foraDaJanela(): boolean {
    return /TEMPLATE_REQUIRED|131047|131026|re-?engagement|24[- ]?h/i.test(`${this.codigo ?? ""} ${this.message}`);
  }
  /** Conversa não existe (id antigo, conversa arquivada ou de outra conta). */
  get naoEncontrado(): boolean {
    return this.status === 404 || /not.?found|NOT_FOUND|invalid conversation/i.test(`${this.codigo ?? ""} ${this.message}`);
  }
}

export interface ContaZernio { id: string; plataforma: string; usuario: string | null; nome: string | null; ativa: boolean | null }
export interface EnvioZernio { messageId: string; conversationId: string }
export interface ConversaZernio { conversationId: string; participantId: string | null; participantName: string | null; atualizadaEm: string | null }
export interface WebhookZernio { _id: string; name?: string; url?: string; events?: string[]; isActive?: boolean; secret?: string; disabledReason?: string | null; [k: string]: unknown }
export interface TemplateZernio { name: string; language: string; status: string; category?: string; id?: string; components?: unknown[]; [k: string]: unknown }

export class Zernio {
  constructor(private chave: string, public readonly accountId: string, private base = ZERNIO_BASE) {
    this.base = base.replace(/\/+$/, "");
  }

  /** Chave e conta do cofre. Falha com mensagem clara se faltar qualquer um dos dois. */
  static async doCofre(db: Db): Promise<Zernio> {
    return new Zernio(await chaveObrigatoria(db, "zernio", "chave"), await chaveObrigatoria(db, "zernio", "account_id"));
  }

  /** Só a chave (conta ainda não escolhida): serve para listar as contas WhatsApp e para o ping da chave. */
  static async soChave(db: Db): Promise<Zernio> {
    return new Zernio(await chaveObrigatoria(db, "zernio", "chave"), (await chave(db, "zernio", "account_id")) ?? "");
  }

  /** Mesmo cliente apontando para outra conta (usado por ?instalar=1 depois de escolher a conta). */
  comConta(accountId: string): Zernio { return new Zernio(this.chave, accountId, this.base); }

  private async req<T = Record<string, unknown>>(metodo: string, caminho: string, corpo?: unknown, extras: Record<string, string> = {}): Promise<T> {
    const r = await fetch(this.base + caminho, {
      method: metodo,
      headers: { Authorization: "Bearer " + this.chave, "Content-Type": "application/json", Accept: "application/json", ...extras },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const txt = await r.text();
    let j: unknown = null;
    try { j = JSON.parse(txt); } catch { j = null; }
    if (!r.ok) {
      const o = (j ?? {}) as Record<string, unknown>;
      const msg = String(o.error ?? o.message ?? txt.slice(0, 300));
      throw new ZernioErro(`Zernio ${metodo} ${caminho} → ${r.status}: ${msg}`, r.status, typeof o.code === "string" ? o.code : null, j);
    }
    // Rota inexistente devolve a landing page em HTML com HTTP 200 (comprovado). Corpo sem JSON com status OK é falha.
    if (j === null) throw new ZernioErro(`Zernio ${metodo} ${caminho} → resposta sem JSON (rota inexistente?)`, 502, "SEM_JSON", txt.slice(0, 200));
    return j as T;
  }

  /** Contas conectadas nesta chave. */
  async listarContas(): Promise<Array<Record<string, unknown>>> {
    const j = await this.req<Record<string, unknown>>("GET", "/accounts");
    return (Array.isArray(j) ? j : (j.accounts ?? j.data ?? [])) as Array<Record<string, unknown>>;
  }

  /** Só as contas WhatsApp, no formato do kit. */
  async listarContasWhatsApp(): Promise<ContaZernio[]> {
    return (await this.listarContas()).filter((a) => a.platform === "whatsapp").map((a) => ({
      id: String(a._id ?? a.id ?? ""),
      plataforma: "whatsapp",
      usuario: typeof a.username === "string" ? a.username : null,
      nome: typeof a.displayName === "string" ? a.displayName : null,
      ativa: typeof a.isActive === "boolean" ? a.isActive : null,
    }));
  }

  /** Prova de vida: a chave funciona e o account_id é uma conta WhatsApp desta chave. */
  async ping(): Promise<ContaZernio> {
    const lista = await this.listarContas();
    const c = lista.find((a) => String(a._id ?? a.id ?? "") === this.accountId);
    if (!c) throw new ZernioErro(`conta ${this.accountId || "(vazia)"} não está entre as ${lista.length} contas desta chave`, 404, "CONTA_NAO_ENCONTRADA");
    if (c.platform && c.platform !== "whatsapp") throw new ZernioErro(`conta ${this.accountId} é ${c.platform}, não whatsapp`, 400, "PLATAFORMA_ERRADA");
    return {
      id: this.accountId,
      plataforma: String(c.platform ?? "whatsapp"),
      usuario: typeof c.username === "string" ? c.username : null,
      nome: typeof c.displayName === "string" ? c.displayName : null,
      ativa: typeof c.isActive === "boolean" ? c.isActive : null,
    };
  }

  /** Texto livre dentro da janela de 24 h. `conversationId` é o `message.conversationId` do webhook. */
  async enviarTexto(conversationId: string, texto: string, opcoes: { linkPreview?: boolean; idempotencia?: string } = {}): Promise<EnvioZernio> {
    const j = await this.req<{ success?: boolean; data?: Record<string, unknown> }>(
      "POST",
      `/inbox/conversations/${encodeURIComponent(conversationId)}/messages`,
      { accountId: this.accountId, message: texto, linkPreview: opcoes.linkPreview ?? true },
      opcoes.idempotencia ? { "Idempotency-Key": opcoes.idempotencia } : {},
    );
    const d = j.data ?? {};
    return { messageId: String(d.messageId ?? ""), conversationId: String(d.conversationId ?? conversationId) };
  }

  /** Mídia por URL pública (imagem, vídeo, áudio ou arquivo) dentro da janela de 24 h. URL de storage do Supabase é aceita. */
  async enviarMidia(conversationId: string, url: string, legenda?: string): Promise<EnvioZernio> {
    const corpo: Record<string, unknown> = { accountId: this.accountId, attachmentUrl: url };
    if (legenda) corpo.message = legenda;
    const j = await this.req<{ success?: boolean; data?: Record<string, unknown> }>("POST", `/inbox/conversations/${encodeURIComponent(conversationId)}/messages`, corpo);
    const d = j.data ?? {};
    return { messageId: String(d.messageId ?? ""), conversationId: String(d.conversationId ?? conversationId) };
  }

  /**
   * Template aprovado pela Meta, para primeiro contato ou fora da janela de 24 h.
   * Cria a conversa se não existir; se existir, entra na mesma. `params` é um array plano na ordem
   * das variáveis (header de texto, corpo, depois um valor por botão de URL dinâmica).
   */
  async enviarTemplate(participantE164: string, templateName: string, lang: string, params: string[], opcoes: { headerMedia?: string } = {}): Promise<EnvioZernio> {
    const participantId = participantE164.replace(/\D/g, "");
    const corpo: Record<string, unknown> = { accountId: this.accountId, participantId, templateName, templateLanguage: lang, templateParams: params };
    if (opcoes.headerMedia) corpo.headerMedia = opcoes.headerMedia;
    const j = await this.req<{ success?: boolean; data?: Record<string, unknown> }>("POST", "/inbox/conversations", corpo);
    const d = j.data ?? {};
    const conv = d.conversationId ?? d.id ?? (d.conversation as Record<string, unknown> | undefined)?.id ?? "";
    return { messageId: String(d.messageId ?? ""), conversationId: String(conv) };
  }

  /**
   * Procura a conversa desta conta com o telefone (dígitos E.164). Só lista: no WhatsApp a Zernio
   * não cria conversa sem template, então "criar" é `enviarTemplate`. Devolve null se não houver.
   */
  async conversaPorParticipante(e164: string, maxPaginas = 10): Promise<ConversaZernio | null> {
    const alvo = e164.replace(/\D/g, "");
    let cursor: string | null = null;
    for (let i = 0; i < maxPaginas; i++) {
      const q = new URLSearchParams({ accountId: this.accountId, platform: "whatsapp", limit: "100" });
      if (cursor) q.set("cursor", cursor);
      const j = await this.req<Record<string, unknown>>("GET", "/inbox/conversations?" + q.toString());
      const lista = (Array.isArray(j) ? j : (j.data ?? j.conversations ?? [])) as Array<Record<string, unknown>>;
      for (const c of lista) {
        const p = String(c.participantId ?? "").replace(/\D/g, "");
        if (p && p === alvo) {
          return {
            conversationId: String(c.id ?? c._id ?? ""),
            participantId: typeof c.participantId === "string" ? c.participantId : null,
            participantName: typeof c.participantName === "string" ? c.participantName : null,
            atualizadaEm: typeof c.updatedTime === "string" ? c.updatedTime : null,
          };
        }
      }
      const pag = (j.pagination ?? {}) as Record<string, unknown>;
      const prox = pag.nextCursor ?? j.nextCursor ?? null;
      cursor = typeof prox === "string" && prox ? prox : null;
      if (!cursor || lista.length === 0) break;
    }
    return null;
  }

  /**
   * Baixa um anexo recebido. A URL de mídia do WhatsApp na Zernio é autenticada (exige o Bearer) e a
   * Meta descarta a mídia depois de dias: baixe ao receber, não depois. 400 nessa rota é permanente.
   */
  async baixarAnexo(url: string): Promise<{ bytes: Uint8Array; mime: string; nome: string | null }> {
    const u = new URL(url);
    const daZernio = /(^|\.)zernio\.com$/i.test(u.hostname) || /(^|\.)getlate\.dev$/i.test(u.hostname);
    if (daZernio && u.pathname.includes("/whatsapp/media/") && !u.searchParams.has("accountId") && this.accountId) u.searchParams.set("accountId", this.accountId);
    const r = await fetch(u.toString(), { headers: daZernio ? { Authorization: "Bearer " + this.chave } : {} });
    if (!r.ok) {
      const extra = r.status === 400 ? " (a Meta já descartou a mídia; repetir não resolve)" : r.status === 401 ? " (URL exige Bearer da Zernio)" : "";
      throw new ZernioErro(`download do anexo → ${r.status}${extra}`, r.status, "ANEXO");
    }
    const bytes = new Uint8Array(await r.arrayBuffer());
    const mime = (r.headers.get("content-type") ?? "application/octet-stream").split(";")[0].trim();
    const cd = r.headers.get("content-disposition") ?? "";
    const nome = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)?.[1] ?? null;
    return { bytes, mime, nome };
  }

  /** Templates da WABA desta conta, lidos direto da Cloud API (um por nome + idioma). */
  async listarTemplates(): Promise<TemplateZernio[]> {
    const j = await this.req<Record<string, unknown>>("GET", "/whatsapp/templates?accountId=" + encodeURIComponent(this.accountId));
    return (Array.isArray(j) ? j : (j.templates ?? j.data ?? [])) as TemplateZernio[];
  }

  async listarWebhooks(): Promise<WebhookZernio[]> {
    const j = await this.req<Record<string, unknown>>("GET", "/webhooks/settings");
    return (Array.isArray(j) ? j : (j.webhooks ?? j.data ?? j.settings ?? [])) as WebhookZernio[];
  }

  /** Cria um webhook. Não faz upsert por URL: liste antes, senão duplica. */
  criarWebhook(o: { nome: string; url: string; eventos: string[]; segredo: string }): Promise<Record<string, unknown>> {
    return this.req("POST", "/webhooks/settings", { name: o.nome, url: o.url, events: o.eventos, secret: o.segredo, isActive: true });
  }

  atualizarWebhook(id: string, patch: { url?: string; eventos?: string[]; segredo?: string; ativo?: boolean; nome?: string }): Promise<Record<string, unknown>> {
    const corpo: Record<string, unknown> = { _id: id };
    if (patch.url !== undefined) corpo.url = patch.url;
    if (patch.eventos !== undefined) corpo.events = patch.eventos;
    if (patch.segredo !== undefined) corpo.secret = patch.segredo;
    if (patch.ativo !== undefined) corpo.isActive = patch.ativo;
    if (patch.nome !== undefined) corpo.name = patch.nome;
    return this.req("PUT", "/webhooks/settings", corpo);
  }
}

// ---------------------------------------------------------------------------
// Webhook: assinatura e normalização do payload (usado por zernio-entrada)
// ---------------------------------------------------------------------------

/** HMAC-SHA256 em hex minúsculo do corpo bruto, chaveado pelo segredo do webhook. Aceita o prefixo `sha256=`. */
export async function assinaturaValida(bruto: string, cabecalho: string | null, segredo: string): Promise<boolean> {
  if (!cabecalho) return false;
  const recebida = cabecalho.replace(/^sha256=/i, "").trim().toLowerCase();
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(bruto));
  const esperada = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (recebida.length !== esperada.length) return false;
  let diff = 0;
  for (let i = 0; i < esperada.length; i++) diff |= recebida.charCodeAt(i) ^ esperada.charCodeAt(i);
  return diff === 0;
}

export function gerarSegredoWebhook(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type TipoMensagemZernio = "texto" | "audio" | "imagem" | "figurinha" | "documento" | "video" | "localizacao" | "contato";
/** Mesmo formato do MensagemNormalizada da Evolution, mais a URL do anexo (que na Zernio exige Bearer para baixar). */
export interface MensagemZernioNormalizada { tipo: TipoMensagemZernio; texto: string; legenda?: string; mime?: string; nomeArquivo?: string; urlAnexo?: string; temMidia: boolean }

const TIPO_ANEXO: Record<string, TipoMensagemZernio> = {
  image: "imagem", video: "video", audio: "audio", voice: "audio", sticker: "figurinha",
  file: "documento", document: "documento", location: "localizacao", contacts: "contato", contact: "contato",
};

// deno-lint-ignore no-explicit-any
export function normalizarMensagemZernio(m: Record<string, any>): MensagemZernioNormalizada | null {
  if (!m) return null;
  const texto = typeof m.text === "string" ? m.text.trim() : "";
  // deno-lint-ignore no-explicit-any
  const anexos: Array<Record<string, any>> = Array.isArray(m.attachments) ? m.attachments : [];
  const meta = (m.metadata ?? {}) as Record<string, unknown>;

  const loc = (meta.location ?? m.location) as Record<string, unknown> | undefined;
  if (loc && (loc.latitude ?? loc.lat) !== undefined) {
    return { tipo: "localizacao", texto: `[localização: ${loc.latitude ?? loc.lat},${loc.longitude ?? loc.lng ?? loc.lon}]`, temMidia: false };
  }
  const contatos = (meta.contacts ?? m.contacts) as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(contatos) && contatos.length) {
    const n = (contatos[0].name as Record<string, unknown> | undefined)?.formatted_name ?? contatos[0].displayName ?? contatos[0].name ?? "";
    return { tipo: "contato", texto: `[contato: ${n}]`, temMidia: false };
  }

  const a = anexos[0];
  if (!a) {
    if (texto) return { tipo: "texto", texto, temMidia: false };
    if (meta.interactiveType) return { tipo: "texto", texto: String(meta.interactiveTitle ?? meta.interactiveId ?? "[resposta interativa]"), temMidia: false };
    return { tipo: "texto", texto: "[mensagem não suportada]", temMidia: false };
  }

  const tipoBruto = String(a.type ?? "").toLowerCase();
  if (tipoBruto === "share") return { tipo: "texto", texto: texto || "[conteúdo compartilhado]", temMidia: false };
  const tipo = TIPO_ANEXO[tipoBruto] ?? "documento";
  const mime: string | undefined = a.mimeType ?? a.mime_type ?? a.mime ?? undefined;
  const nome: string | undefined = a.fileName ?? a.filename ?? a.name ?? undefined;
  const url: string | undefined = typeof a.url === "string" && a.url ? a.url : undefined;
  const legenda = texto || undefined;
  switch (tipo) {
    case "audio": return { tipo, texto: "[áudio]", mime: mime ?? "audio/ogg", urlAnexo: url, temMidia: !!url };
    case "imagem": return { tipo, texto: "[imagem]", legenda, mime: mime ?? "image/jpeg", urlAnexo: url, temMidia: !!url };
    case "figurinha": return { tipo, texto: "[figurinha]", mime: mime ?? "image/webp", urlAnexo: url, temMidia: !!url };
    case "video": return { tipo, texto: "[vídeo]", legenda, mime: mime ?? "video/mp4", urlAnexo: url, temMidia: !!url };
    case "localizacao": return { tipo, texto: `[localização: ${a.latitude ?? "?"},${a.longitude ?? "?"}]`, temMidia: false };
    case "contato": return { tipo, texto: `[contato: ${a.name ?? ""}]`, temMidia: false };
    default: return { tipo: "documento", texto: `[documento: ${nome ?? "arquivo"}]`, legenda, mime, nomeArquivo: nome, urlAnexo: url, temMidia: !!url };
  }
}

export interface ReferralZernio { ctwa_clid: string; source_url?: string; source_id?: string; source_type?: string; headline?: string; body?: string }

/** Clique em anúncio (Click-to-WhatsApp). A Meta manda `referral` só na primeira mensagem depois do clique. */
// deno-lint-ignore no-explicit-any
export function extrairReferral(p: Record<string, any>): ReferralZernio | null {
  const m = p?.message ?? {};
  const meta = m.metadata ?? {};
  const cm = p?.conversation?.metadata ?? {};
  const r = meta.referral ?? m.referral ?? p?.referral ?? null;
  const clid = r?.ctwa_clid ?? meta.ctwa_clid ?? cm.ctwa_clid ?? null;
  if (!clid) return null;
  const s = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  return {
    ctwa_clid: String(clid),
    source_url: s(r?.source_url) ?? s(cm.ctwa_source_url),
    source_id: s(r?.source_id) ?? s(cm.ctwa_source_id),
    source_type: s(r?.source_type) ?? s(cm.ctwa_source_type),
    headline: s(r?.headline) ?? s(cm.ctwa_headline),
    body: s(r?.body),
  };
}

/** Telefone bruto e nome de quem mandou, nas formas em que o payload já apareceu em produção. */
// deno-lint-ignore no-explicit-any
export function remetenteZernio(p: Record<string, any>): { telefone: string | null; nome: string | null; senderId: string | null } {
  const s = p?.message?.sender ?? {};
  const c = p?.conversation ?? {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    telefone: str(s.phoneNumber) ?? str(c.participantId) ?? str(s.id),
    nome: str(s.name) ?? str(c.participantName) ?? str(s.username),
    senderId: str(s.id) ?? str(s.businessScopedUserId),
  };
}
