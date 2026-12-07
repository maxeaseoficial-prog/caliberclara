// SDR Kit · cliente da Evolution API v2 (WhatsApp por QR). URL e chave vêm do cofre.
import type { Db } from "./db.ts";
import { chaveObrigatoria } from "./cofre.ts";

export const EVENTOS_WEBHOOK = [
  "QRCODE_UPDATED", "CONNECTION_UPDATE", "MESSAGES_UPSERT", "MESSAGES_SET", "MESSAGES_UPDATE",
  "CONTACTS_UPSERT", "CONTACTS_UPDATE", "CHATS_SET", "SEND_MESSAGE",
];

/** Resposta de /instance/create e /instance/connect (v2). */
export interface RespostaQr { base64?: string; code?: string; pairingCode?: string; count?: number; instance?: { instanceName?: string; state?: string } }
export interface RespostaCriarInstancia { instance?: { instanceName?: string; instanceId?: string; status?: string }; hash?: unknown; qrcode?: RespostaQr }
export interface ResumoInstancia { nome: string; estado: string; numero: string | null; nomePerfil: string | null }

export class Evolution {
  constructor(private base: string, private apikey: string) { this.base = base.replace(/\/+$/, ""); }

  static async doCofre(db: Db): Promise<Evolution> {
    return new Evolution(await chaveObrigatoria(db, "evolution", "url"), await chaveObrigatoria(db, "evolution", "chave"));
  }

  private async req<T = unknown>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    const r = await fetch(this.base + caminho, {
      method: metodo,
      headers: { apikey: this.apikey, "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const txt = await r.text();
    let j: unknown = txt; try { j = JSON.parse(txt); } catch { /* texto puro */ }
    if (!r.ok) throw new Error(`Evolution ${metodo} ${caminho} → ${r.status}: ${txt.slice(0, 300)}`);
    return j as T;
  }

  /** Prova de vida do servidor e da chave. */
  ping() { return this.req<unknown[]>("GET", "/instance/fetchInstances"); }

  listarInstancias() { return this.req<Array<Record<string, unknown>>>("GET", "/instance/fetchInstances"); }

  criarInstancia(nome: string, webhookUrl: string) {
    return this.req<RespostaCriarInstancia>("POST", "/instance/create", {
      instanceName: nome, integration: "WHATSAPP-BAILEYS", qrcode: true,
      rejectCall: true, msgCall: "Não atendemos chamadas por aqui. Pode escrever que a gente responde.",
      groupsIgnore: true, alwaysOnline: false, readMessages: true, readStatus: false, syncFullHistory: false,
      webhook: { url: webhookUrl, byEvents: false, base64: true, events: EVENTOS_WEBHOOK },
    });
  }

  definirWebhook(nome: string, url: string) {
    return this.req("POST", `/webhook/set/${nome}`, { webhook: { enabled: true, url, webhookByEvents: false, webhookBase64: true, events: EVENTOS_WEBHOOK } });
  }

  definirConfiguracoes(nome: string) {
    return this.req("POST", `/settings/set/${nome}`, {
      rejectCall: true, msgCall: "Não atendemos chamadas por aqui. Pode escrever que a gente responde.",
      groupsIgnore: true, alwaysOnline: false, readMessages: true, readStatus: false, syncFullHistory: false,
    });
  }

  /** QR (base64) ou, com número, código de pareamento. Se já conectada, devolve instance.state = "open". */
  conectar(nome: string, numero?: string) {
    const q = numero ? `?number=${encodeURIComponent(numero)}` : "";
    return this.req<RespostaQr>("GET", `/instance/connect/${nome}${q}`);
  }

  estado(nome: string) {
    return this.req<{ instance?: { state?: string; instanceName?: string }; state?: string }>("GET", `/instance/connectionState/${nome}`);
  }

  logout(nome: string) { return this.req("DELETE", `/instance/logout/${nome}`); }
  apagar(nome: string) { return this.req("DELETE", `/instance/delete/${nome}`); }

  presenca(nome: string, numero: string, ms = 2000) {
    return this.req("POST", `/chat/sendPresence/${nome}`, { number: numero, presence: "composing", delay: ms }).catch(() => null);
  }

  enviarTexto(nome: string, numero: string, texto: string, delayMs = 1200) {
    return this.req<{ key?: { id?: string } }>("POST", `/message/sendText/${nome}`, { number: numero, text: texto, delay: delayMs, linkPreview: true });
  }

  enviarMidia(nome: string, numero: string, url: string, tipo: "image" | "document" | "video", legenda?: string, nomeArquivo?: string) {
    return this.req<{ key?: { id?: string } }>("POST", `/message/sendMedia/${nome}`, { number: numero, mediatype: tipo, media: url, caption: legenda, fileName: nomeArquivo });
  }

  /** Mídia em base64 a partir da mensagem recebida. */
  baixarMidia(nome: string, mensagem: { key: { id: string; remoteJid?: string; fromMe?: boolean } }) {
    return this.req<{ base64?: string; mimetype?: string; fileName?: string; media?: { base64?: string } }>("POST", `/chat/getBase64FromMediaMessage/${nome}`, { message: mensagem, convertToMp4: false });
  }

  async fotoPerfil(nome: string, numero: string): Promise<string | null> {
    try {
      const r = await this.req<{ profilePictureUrl?: string | null }>("POST", `/chat/fetchProfilePictureUrl/${nome}`, { number: numero });
      return r?.profilePictureUrl ?? null;
    } catch { return null; }
  }

  listarChats(nome: string) { return this.req<unknown>("POST", `/chat/findChats/${nome}`, {}); }

  /** `limit` é o nome antigo; v2 pagina por `offset` (tamanho da página) e `page`. Manda os dois. */
  buscarMensagens(nome: string, remoteJid: string, limite = 50) {
    return this.req<unknown>("POST", `/chat/findMessages/${nome}`, { where: { key: { remoteJid } }, limit: limite, offset: limite, page: 1 });
  }
}

/** A Evolution devolve lista ora como array, ora embrulhada: `{data}`, `{messages:{records}}`, `{messages}`, `{records}`. */
export function listaEvolution(d: unknown): Array<Record<string, any>> {
  if (Array.isArray(d)) return d as Array<Record<string, any>>;
  const o = (d ?? {}) as Record<string, any>;
  if (Array.isArray(o.data)) return o.data;
  if (Array.isArray(o.messages?.records)) return o.messages.records;
  if (Array.isArray(o.messages)) return o.messages;
  if (Array.isArray(o.records)) return o.records;
  if (Array.isArray(o.chats)) return o.chats;
  if (Array.isArray(o.contacts)) return o.contacts;
  return [];
}

/** Item de /instance/fetchInstances muda de formato entre versões (v2.0 `{instance:{...}}`, v2.2+ plano). */
export function resumoInstancia(i: Record<string, any>): ResumoInstancia {
  const inst = (i?.instance ?? i) as Record<string, any>;
  const dono = String(inst.ownerJid ?? inst.owner ?? i?.ownerJid ?? "");
  return {
    nome: String(inst.instanceName ?? inst.name ?? i?.name ?? ""),
    estado: String(inst.connectionStatus ?? inst.state ?? inst.status ?? i?.connectionStatus ?? "close"),
    numero: dono ? dono.split("@")[0].split(":")[0] : null,
    nomePerfil: (inst.profileName ?? i?.profileName ?? null) as string | null,
  };
}

/** `messageTimestamp` vem como número em segundos, string, ou Long `{low, high}`. */
export function tempoDaMensagem(m: Record<string, any>): Date {
  const t = m?.messageTimestamp;
  let seg = 0;
  if (typeof t === "number") seg = t;
  else if (typeof t === "string") seg = Number(t);
  else if (t && typeof t === "object") seg = Number(t.low ?? t.seconds ?? 0);
  if (!Number.isFinite(seg) || seg <= 0) return new Date();
  if (seg > 1e12) seg = Math.floor(seg / 1000); // já veio em ms
  return new Date(seg * 1000);
}

/** Base64 puro ou data URL → bytes (+ mime se vier no prefixo). */
export function decodificarBase64(entrada: string): { bytes: Uint8Array; mime: string | null } {
  let b64 = entrada.trim(); let mime: string | null = null;
  const m = b64.match(/^data:([^;,]+)(?:;[^,]*)?,(.*)$/s);
  if (m) { mime = m[1]; b64 = m[2]; }
  const bin = atob(b64.replace(/\s+/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime };
}

/** Telefone real de uma mensagem: resolve @lid pelo remoteJidAlt/senderPn quando a Evolution manda. */
export function jidReal(m: Record<string, any>): string {
  const jid = String(m?.key?.remoteJid ?? "");
  if (!jid.endsWith("@lid")) return jid;
  return String(m?.key?.remoteJidAlt ?? m?.senderPn ?? m?.key?.senderPn ?? jid);
}

/** Extrai texto e tipo de uma mensagem do webhook (messages.upsert / messages.set). Null = não vira mensagem. */
export interface MensagemNormalizada { tipo: "texto" | "audio" | "imagem" | "figurinha" | "documento" | "video" | "localizacao" | "contato"; texto: string; legenda?: string; mime?: string; nomeArquivo?: string; temMidia: boolean }
export function normalizarMensagemEvolution(m: Record<string, any>): MensagemNormalizada | null {
  if (!m) return null;
  // embrulhos: temporária, visualização única, edição
  if (m.ephemeralMessage?.message) return normalizarMensagemEvolution(m.ephemeralMessage.message);
  if (m.viewOnceMessage?.message) return normalizarMensagemEvolution(m.viewOnceMessage.message);
  if (m.viewOnceMessageV2?.message) return normalizarMensagemEvolution(m.viewOnceMessageV2.message);
  if (m.viewOnceMessageV2Extension?.message) return normalizarMensagemEvolution(m.viewOnceMessageV2Extension.message);
  if (m.editedMessage?.message) return normalizarMensagemEvolution(m.editedMessage.message);
  if (m.conversation) return { tipo: "texto", texto: m.conversation, temMidia: false };
  if (m.extendedTextMessage?.text) return { tipo: "texto", texto: m.extendedTextMessage.text, temMidia: false };
  if (m.audioMessage) return { tipo: "audio", texto: "[áudio]", mime: m.audioMessage.mimetype ?? "audio/ogg", temMidia: true };
  if (m.imageMessage) return { tipo: "imagem", texto: "[imagem]", legenda: m.imageMessage.caption, mime: m.imageMessage.mimetype ?? "image/jpeg", temMidia: true };
  if (m.stickerMessage) return { tipo: "figurinha", texto: "[figurinha]", mime: m.stickerMessage.mimetype ?? "image/webp", temMidia: true };
  if (m.documentMessage || m.documentWithCaptionMessage) {
    const d = m.documentMessage ?? m.documentWithCaptionMessage?.message?.documentMessage ?? {};
    return { tipo: "documento", texto: `[documento: ${d.fileName ?? "arquivo"}]`, legenda: d.caption, mime: d.mimetype, nomeArquivo: d.fileName, temMidia: true };
  }
  if (m.videoMessage) return { tipo: "video", texto: "[vídeo]", legenda: m.videoMessage.caption, mime: m.videoMessage.mimetype ?? "video/mp4", temMidia: true };
  if (m.ptvMessage) return { tipo: "video", texto: "[vídeo]", mime: m.ptvMessage.mimetype ?? "video/mp4", temMidia: true };
  if (m.locationMessage) return { tipo: "localizacao", texto: `[localização: ${m.locationMessage.degreesLatitude},${m.locationMessage.degreesLongitude}]`, temMidia: false };
  if (m.liveLocationMessage) return { tipo: "localizacao", texto: `[localização: ${m.liveLocationMessage.degreesLatitude},${m.liveLocationMessage.degreesLongitude}]`, temMidia: false };
  if (m.contactMessage) return { tipo: "contato", texto: `[contato: ${m.contactMessage.displayName ?? ""}]`, temMidia: false };
  if (m.contactsArrayMessage) return { tipo: "contato", texto: `[contatos: ${m.contactsArrayMessage.displayName ?? ""}]`, temMidia: false };
  // respostas de botão/lista/template viram texto
  if (m.buttonsResponseMessage?.selectedDisplayText) return { tipo: "texto", texto: m.buttonsResponseMessage.selectedDisplayText, temMidia: false };
  if (m.listResponseMessage?.title) return { tipo: "texto", texto: m.listResponseMessage.title, temMidia: false };
  if (m.templateButtonReplyMessage?.selectedDisplayText) return { tipo: "texto", texto: m.templateButtonReplyMessage.selectedDisplayText, temMidia: false };
  if (m.interactiveResponseMessage?.body?.text) return { tipo: "texto", texto: m.interactiveResponseMessage.body.text, temMidia: false };
  // não vira mensagem: reação, protocolo (apagar/editar), chave de grupo, enquete, evento
  if (m.reactionMessage || m.protocolMessage || m.senderKeyDistributionMessage || m.pollUpdateMessage || m.pollCreationMessage || m.eventMessage) return null;
  const chaves = Object.keys(m).filter((k) => k !== "messageContextInfo" && k !== "base64");
  if (chaves.length === 0) return null;
  return { tipo: "texto", texto: "[mensagem não suportada]", temMidia: false };
}
