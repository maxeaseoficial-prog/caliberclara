// Cáliber Clara · endpoint para a ponte do WhatsApp (roda no computador) pedir a resposta da Clara.
// Protegido por segredo (CLARA_BRIDGE_SECRET): sem ele, ninguém gasta a cota da IA.
import { createFileRoute } from "@tanstack/react-router";
import { rodarClara, type MensagemChat } from "@/lib/clara-ia";

const CANAIS = ["instagram", "whatsapp", "linkedin"] as const;

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

export const Route = createFileRoute("/api/clara")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const segredo = process.env["CLARA_BRIDGE_SECRET"];
        const enviado = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!segredo || !enviado || enviado !== segredo) return json({ erro: "Não autorizado." }, 401);
        let corpo: { canal?: string; origem?: string; historico?: unknown };
        try {
          corpo = (await request.json()) as typeof corpo;
        } catch {
          return json({ erro: "JSON inválido." }, 400);
        }
        const canal = CANAIS.find((c) => c === corpo.canal) ?? "whatsapp";
        const origem = corpo.origem === "frio" ? "frio" : "entrada";
        const historico = (Array.isArray(corpo.historico) ? corpo.historico : [])
          .filter((m): m is MensagemChat => !!m && typeof m === "object" && typeof (m as MensagemChat).texto === "string" && ((m as MensagemChat).papel === "lead" || (m as MensagemChat).papel === "clara"))
          .map((m) => ({ papel: m.papel, texto: m.texto.slice(0, 2000) }));
        try {
          return json(await rodarClara({ canal, origem, historico }));
        } catch (e) {
          return json({ erro: e instanceof Error ? e.message : "Falha na IA." }, 502);
        }
      },
    },
  },
});
