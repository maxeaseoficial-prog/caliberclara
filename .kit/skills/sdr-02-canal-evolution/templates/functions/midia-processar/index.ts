// midia-processar · interna. Recebe a mídia de uma mensagem (base64 do webhook, baixada da Evolution ou pela URL da Zernio), guarda no
// bucket privado `midias` em leads/<lead_id>/<mensagem_id>.<ext>, e transforma em texto: áudio vira transcrição,
// imagem vira descrição. No fim marca a mensagem como processada e empurra a fila do lead para depois da transcrição.
import { json, lerJson, mensagemDeErro, ping, preflight } from "../_shared/cors.ts";
import { configuracoes, dbServico, registrarEvento, type Db } from "../_shared/db.ts";
import { exigirInterno } from "../_shared/ambiente.ts";
import { decodificarBase64, Evolution } from "../_shared/evolution.ts";
import { descreverImagem, transcreverAudio } from "../_shared/ia.ts";
import { Zernio } from "../_shared/zernio.ts";

const FUNCAO = "midia-processar";
const VERSAO = "2026-09-07-1";
const BUCKET = "midias";

interface Corpo {
  mensagem_id?: string; instancia?: string; key?: { id: string; remoteJid?: string; fromMe?: boolean };
  tipo?: string; mime?: string | null; legenda?: string | null; nome_arquivo?: string | null; base64?: string | null;
  canal?: string; url_anexo?: string | null; // canal Zernio: a mídia chega por URL autenticada, não por base64/key
}
interface Mensagem { id: string; lead_id: string; direcao: string; origem: string; tipo: string; conteudo: string; midia_mime: string | null }

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const pg = ping(req, FUNCAO, VERSAO); if (pg) return pg;

  const db = dbServico();
  let corpo: Corpo = {};
  try {
    if (!(await exigirInterno(req, db))) return json({ ok: false, erro: "chamada interna apenas" }, 401);
    corpo = await lerJson<Corpo>(req);
    if (!corpo.mensagem_id) return json({ ok: false, erro: "mensagem_id obrigatório" }, 400);

    const { data: msg, error } = await db.from("mensagens").select("id, lead_id, direcao, origem, tipo, conteudo, midia_mime").eq("id", corpo.mensagem_id).single();
    if (error || !msg) return json({ ok: false, erro: "mensagem não encontrada" }, 404);

    const resultado = await processar(db, msg as Mensagem, corpo);
    return json({ ok: true, ...resultado });
  } catch (e) {
    const erro = mensagemDeErro(e);
    console.error(`[${FUNCAO}]`, erro);
    if (corpo.mensagem_id) {
      // não deixa a mensagem presa: marca processada e acorda o agente com o texto provisório ("[áudio]")
      const { data: msg } = await db.from("mensagens").update({ processada: true }).eq("id", corpo.mensagem_id).select("lead_id, direcao, origem").maybeSingle();
      if (msg) {
        await registrarEvento(db, msg.lead_id as string, "erro", `Mídia não processada: ${erro}`, { mensagem_id: corpo.mensagem_id, tipo: corpo.tipo });
        await reagendar(db, msg as Mensagem);
      }
    }
    return json({ ok: false, erro }, 500);
  }
});

async function processar(db: Db, msg: Mensagem, corpo: Corpo): Promise<Record<string, unknown>> {
  const tipo = corpo.tipo ?? msg.tipo;
  const { bytes, mime } = await obterBytes(db, corpo, msg);
  const caminho = `leads/${msg.lead_id}/${msg.id}.${extensao(mime, corpo.nome_arquivo)}`;

  const { error: erroUpload } = await db.storage.from(BUCKET).upload(caminho, new Blob([bytes as BlobPart], { type: mime }), { contentType: mime, upsert: true });
  if (erroUpload) throw new Error(`upload no bucket ${BUCKET}: ${erroUpload.message}`);

  const mudanca: Record<string, unknown> = { midia_url: caminho, midia_mime: mime, processada: true };
  let conteudo: string | null = null;

  if (tipo === "audio") {
    try {
      const texto = await transcreverAudio(db, bytes, mime);
      conteudo = texto ? `[áudio] ${texto}` : "[áudio sem fala]";
    } catch (e) {
      conteudo = "[áudio não transcrito]";
      await registrarEvento(db, msg.lead_id, "erro", `Transcrição falhou: ${mensagemDeErro(e)}`, { mensagem_id: msg.id });
    }
  } else if (tipo === "imagem") {
    const legenda = corpo.legenda?.trim() || null;
    try {
      const cfg = await configuracoes(db);
      const descricao = await descreverImagem(db, cfg.modelo_ia, bytesParaBase64(bytes), mime, legenda ?? undefined);
      conteudo = `[imagem] ${descricao}${legenda ? ` Legenda: ${legenda}` : ""}`;
    } catch (e) {
      conteudo = `[imagem]${legenda ? ` ${legenda}` : ""}`;
      await registrarEvento(db, msg.lead_id, "erro", `Descrição de imagem falhou: ${mensagemDeErro(e)}`, { mensagem_id: msg.id });
    }
  }
  // figurinha, documento e vídeo: só guardam o arquivo; o texto provisório já descreve

  if (conteudo) mudanca.conteudo = conteudo;
  const { error } = await db.from("mensagens").update(mudanca).eq("id", msg.id);
  if (error) throw new Error("atualizar mensagem: " + error.message);

  if (tipo === "audio" || tipo === "imagem") await reagendar(db, msg);
  return { mensagem_id: msg.id, tipo, caminho, bytes: bytes.length, conteudo: conteudo ?? msg.conteudo };
}

/** Empurra a fila do lead para depois da transcrição (só entrada em tempo real; histórico nunca acorda o agente). */
async function reagendar(db: Db, msg: Pick<Mensagem, "lead_id" | "direcao" | "origem">): Promise<void> {
  if (msg.direcao !== "entrada" || msg.origem === "historico") return;
  const { error } = await db.rpc("agendar_processamento", { p_lead_id: msg.lead_id });
  if (error) console.error(`[${FUNCAO}] agendar_processamento`, error.message);
}

async function obterBytes(db: Db, corpo: Corpo, msg: Mensagem): Promise<{ bytes: Uint8Array; mime: string }> {
  const mimePadrao = corpo.mime ?? msg.midia_mime ?? "application/octet-stream";
  if (corpo.base64) {
    const d = decodificarBase64(corpo.base64);
    if (d.bytes.length) return { bytes: d.bytes, mime: limparMime(d.mime ?? mimePadrao) };
  }
  if (corpo.url_anexo) {
    // canal Zernio: a URL exige o Bearer da conta e a Meta descarta a mídia em dias (400 é permanente, não adianta repetir)
    const r = await (await Zernio.doCofre(db)).baixarAnexo(corpo.url_anexo);
    return { bytes: r.bytes, mime: limparMime(r.mime && r.mime !== "application/octet-stream" ? r.mime : mimePadrao) };
  }
  if (!corpo.instancia || !corpo.key?.id) throw new Error("sem base64, sem url_anexo e sem instancia/key para baixar a mídia");
  const ev = await Evolution.doCofre(db);
  const r = await ev.baixarMidia(corpo.instancia, { key: { id: corpo.key.id, remoteJid: corpo.key.remoteJid, fromMe: corpo.key.fromMe } });
  const b64 = r?.base64 ?? r?.media?.base64;
  if (!b64) throw new Error("Evolution não devolveu base64 da mídia");
  const d = decodificarBase64(b64);
  return { bytes: d.bytes, mime: limparMime(d.mime ?? r.mimetype ?? mimePadrao) };
}

/** "audio/ogg; codecs=opus" → "audio/ogg" */
function limparMime(m: string): string { return m.split(";")[0].trim().toLowerCase() || "application/octet-stream"; }

function extensao(mime: string, nomeArquivo?: string | null): string {
  const tabela: Record<string, string> = {
    "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/wav": "wav", "audio/webm": "webm",
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
    "video/mp4": "mp4", "video/3gpp": "3gp", "video/webm": "webm",
    "application/pdf": "pdf", "text/plain": "txt", "application/zip": "zip",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "application/msword": "doc", "application/vnd.ms-excel": "xls",
  };
  if (tabela[mime]) return tabela[mime];
  const doNome = (nomeArquivo ?? "").split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
  if (doNome && doNome.length <= 5) return doNome;
  return mime.split("/")[1]?.replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
}

function bytesParaBase64(bytes: Uint8Array): string {
  let bin = "";
  const bloco = 0x8000;
  for (let i = 0; i < bytes.length; i += bloco) bin += String.fromCharCode(...bytes.subarray(i, i + bloco));
  return btoa(bin);
}
