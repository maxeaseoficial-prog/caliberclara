// Cáliber Clara · servidor da IA. Chama a Groq e, se falhar ou estourar o limite, cai no Gemini.
// As chaves ficam só no servidor (variáveis GROQ_API_KEY e GEMINI_API_KEY da Vercel).
import { createServerFn } from "@tanstack/react-start";
import { montarPrompt, type CANAIS_TESTE } from "./clara-alma";

export interface MensagemChat {
  papel: "lead" | "clara";
  texto: string;
}

export interface RespostaClara {
  resposta: string;
  temperatura: "frio" | "morno" | "quente";
  etapa: "novo" | "contatado" | "conversa" | "qualificado" | "reuniao" | "time";
  passar_humano: boolean;
  motivo: string;
  modelo: string;
}

interface Entrada {
  canal: keyof typeof CANAIS_TESTE;
  origem: "entrada" | "frio";
  historico: MensagemChat[];
}

const TEMPOS_MS = 25_000;

async function chamarGroq(sistema: string, h: MensagemChat[], chave: string): Promise<{ texto: string; modelo: string }> {
  const modelo = "openai/gpt-oss-120b";
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
    body: JSON.stringify({
      model: modelo,
      temperature: 0.6,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: sistema },
        ...h.map((m) => ({ role: m.papel === "lead" ? "user" : "assistant", content: m.texto })),
      ],
    }),
    signal: AbortSignal.timeout(TEMPOS_MS),
  });
  if (!r.ok) throw new Error(`Groq ${r.status}`);
  const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
  const texto = j.choices?.[0]?.message?.content;
  if (!texto) throw new Error("Groq sem resposta");
  return { texto, modelo: `Groq · ${modelo}` };
}

async function chamarGemini(sistema: string, h: MensagemChat[], chave: string): Promise<{ texto: string; modelo: string }> {
  const modelo = "gemini-2.5-flash";
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      contents: h.map((m) => ({ role: m.papel === "lead" ? "user" : "model", parts: [{ text: m.texto }] })),
      generationConfig: { temperature: 0.6, responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(TEMPOS_MS),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}`);
  const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const texto = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
  if (!texto) throw new Error("Gemini sem resposta");
  return { texto, modelo: `Google · ${modelo}` };
}

function lerJson(texto: string): Omit<RespostaClara, "modelo"> {
  const limpo = texto.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const ini = limpo.indexOf("{");
  const fim = limpo.lastIndexOf("}");
  let o: Record<string, unknown> = {};
  try {
    o = JSON.parse(limpo.slice(ini, fim + 1)) as Record<string, unknown>;
  } catch {
    return { resposta: limpo || "Pode repetir?", temperatura: "frio", etapa: "conversa", passar_humano: false, motivo: "Resposta fora do formato." };
  }
  const temps = ["frio", "morno", "quente"] as const;
  const etapas = ["novo", "contatado", "conversa", "qualificado", "reuniao", "time"] as const;
  const t = temps.find((x) => x === o["temperatura"]) ?? "frio";
  const e = etapas.find((x) => x === o["etapa"]) ?? "conversa";
  return {
    resposta: typeof o["resposta"] === "string" ? o["resposta"] : "Pode repetir?",
    temperatura: t,
    etapa: e,
    passar_humano: o["passar_humano"] === true,
    motivo: typeof o["motivo"] === "string" ? o["motivo"] : "",
  };
}

export async function rodarClara(data: Entrada): Promise<RespostaClara> {
  const historico = data.historico.slice(-20);
  if (historico.length === 0) throw new Error("Sem mensagem para responder.");
  const sistema = montarPrompt(data.canal, data.origem);
  const groq = process.env["GROQ_API_KEY"];
  const gemini = process.env["GEMINI_API_KEY"];
  const erros: string[] = [];
  const tentativas: (() => Promise<{ texto: string; modelo: string }>)[] = [];
  if (groq) tentativas.push(() => chamarGroq(sistema, historico, groq));
  if (gemini) tentativas.push(() => chamarGemini(sistema, historico, gemini));
  if (tentativas.length === 0) throw new Error("Nenhuma chave de IA configurada no servidor.");
  for (const t of tentativas) {
    try {
      const { texto, modelo } = await t();
      return { ...lerJson(texto), modelo };
    } catch (e) {
      erros.push(e instanceof Error ? e.message : "erro");
    }
  }
  throw new Error(`Os modelos não responderam (${erros.join("; ")}).`);
}

export const responderComoClara = createServerFn({ method: "POST" })
  .validator((d: Entrada) => d)
  .handler(async ({ data }): Promise<RespostaClara> => rodarClara(data));
