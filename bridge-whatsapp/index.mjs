// Cáliber Clara · ponte de teste do WhatsApp (QR code).
// Conecta um chip como "aparelho conectado", recebe mensagens e responde com a Clara (via Vercel).
// Regras de segurança: só responde a números permitidos, nunca a grupos, nunca inicia conversa.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } from "baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";

const aqui = path.dirname(fileURLToPath(import.meta.url));

// Lê o .env sem depender de pacote extra.
function lerEnv() {
  const arquivo = path.join(aqui, ".env");
  if (!fs.existsSync(arquivo)) return;
  for (const linha of fs.readFileSync(arquivo, "utf8").split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
lerEnv();

const URL_CLARA = process.env.CLARA_URL;
const SEGREDO = process.env.CLARA_BRIDGE_SECRET;
const PERMITIDOS = (process.env.NUMEROS_PERMITIDOS ?? "").split(",").map((n) => n.replace(/\D/g, "")).filter(Boolean);

if (!URL_CLARA || !SEGREDO) {
  console.error("Faltou CLARA_URL ou CLARA_BRIDGE_SECRET no arquivo .env desta pasta.");
  process.exit(1);
}
if (PERMITIDOS.length === 0) {
  console.warn("Atenção: NUMEROS_PERMITIDOS está vazio. A Clara não vai responder ninguém.");
}

const historicos = new Map(); // número -> últimas mensagens
const emAndamento = new Set();
const log = pino({ level: "silent" });
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function soDigitos(jid) {
  return (jid ?? "").split("@")[0].split(":")[0].replace(/\D/g, "");
}
function textoDe(msg) {
  const m = msg.message;
  if (!m) return "";
  return m.conversation ?? m.extendedTextMessage?.text ?? m.imageMessage?.caption ?? m.videoMessage?.caption ?? "";
}

async function perguntarParaClara(historico) {
  const r = await fetch(URL_CLARA, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${SEGREDO}` },
    body: JSON.stringify({ canal: "whatsapp", origem: "entrada", historico }),
    signal: AbortSignal.timeout(40_000),
  });
  if (!r.ok) throw new Error(`Clara respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function iniciar() {
  const { state, saveCreds } = await useMultiFileAuthState(path.join(aqui, "sessao"));
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ version, auth: state, logger: log, browser: ["Cáliber Clara", "Chrome", "1.0"], markOnlineOnConnect: false, syncFullHistory: false });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log("\nEscaneie este QR no WhatsApp do chip de teste: Configurações > Aparelhos conectados > Conectar um aparelho.\n");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") console.log("Conectado. A Clara está atendendo os números permitidos:", PERMITIDOS.join(", ") || "(nenhum)");
    if (connection === "close") {
      const codigo = lastDisconnect?.error?.output?.statusCode;
      if (codigo === DisconnectReason.loggedOut) {
        console.log("O aparelho foi desconectado pelo celular. Apague a pasta 'sessao' e rode de novo para gerar outro QR.");
        process.exit(0);
      }
      console.log("Conexão caiu (código", codigo, "). Reconectando em 3s…");
      setTimeout(iniciar, 3000);
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      try {
        const jid = msg.key.remoteJid;
        if (!jid || msg.key.fromMe) continue;
        if (jid.endsWith("@g.us") || jid === "status@broadcast" || jid.endsWith("@broadcast")) continue;
        const texto = textoDe(msg).trim();
        if (!texto) continue;

        // No WhatsApp novo o contato pode vir como @lid; o número real vem em campos alternativos.
        const candidatos = [msg.key.senderPn, msg.key.remoteJidAlt, msg.key.participantPn, jid].map(soDigitos).filter(Boolean);
        const numero = candidatos.find((n) => PERMITIDOS.some((p) => n.endsWith(p) || p.endsWith(n)));
        if (!numero) {
          console.log(`Mensagem ignorada (número fora da lista): ${candidatos.join(" / ")}. Para liberar, coloque o número em NUMEROS_PERMITIDOS.`);
          continue;
        }
        if (emAndamento.has(jid)) continue;
        emAndamento.add(jid);
        try {
          const h = historicos.get(jid) ?? [];
          h.push({ papel: "lead", texto });
          console.log(`[${numero}] lead: ${texto}`);
          await sock.readMessages([msg.key]);
          await sock.sendPresenceUpdate("composing", jid);
          const r = await perguntarParaClara(h.slice(-20));
          await dormir(1500 + Math.min(4000, r.resposta.length * 25)); // ritmo humano
          await sock.sendMessage(jid, { text: r.resposta });
          await sock.sendPresenceUpdate("paused", jid);
          h.push({ papel: "clara", texto: r.resposta });
          historicos.set(jid, h.slice(-30));
          console.log(`[${numero}] Clara (${r.temperatura}/${r.etapa}${r.passar_humano ? "/passar ao time" : ""}): ${r.resposta}`);
        } finally {
          emAndamento.delete(jid);
        }
      } catch (e) {
        console.error("Erro ao responder:", e instanceof Error ? e.message : e);
      }
    }
  });
}

iniciar();
