// Cáliber Clara · Conversas: simulador. Você faz o papel do lead e a Clara responde de verdade.
import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, RotateCcw, Send } from "lucide-react";
import { SeloCanal, SeloTemperatura } from "@/components/crm/CrmInterativo";
import { responderComoClara, type MensagemChat, type RespostaClara } from "@/lib/clara-ia";
import { CANAIS_CRM, ETAPAS_CRM, type CanalLead } from "@/lib/crm-visual";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/conversas")({
  head: () => ({ meta: [{ title: "Conversas · Cáliber Clara" }] }),
  component: Conversas,
});

function Conversas() {
  const [canal, setCanal] = useState<CanalLead>("instagram");
  const [origem, setOrigem] = useState<"entrada" | "frio">("entrada");
  const [msgs, setMsgs] = useState<MensagemChat[]>([]);
  const [texto, setTexto] = useState("");
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ultima, setUltima] = useState<RespostaClara | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fim.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, lendo]);

  async function enviar(historico: MensagemChat[]) {
    setLendo(true);
    setErro(null);
    try {
      const r = await responderComoClara({ data: { canal, origem, historico } });
      setMsgs([...historico, { papel: "clara", texto: r.resposta }]);
      setUltima(r);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível falar com a Clara.");
    } finally {
      setLendo(false);
    }
  }

  function mandar() {
    const t = texto.trim();
    if (!t || lendo) return;
    setTexto("");
    const h = [...msgs, { papel: "lead" as const, texto: t }];
    setMsgs(h);
    void enviar(h);
  }

  function reiniciar() {
    setMsgs([]);
    setUltima(null);
    setErro(null);
  }

  const etapa = ETAPAS_CRM.find((e) => e.id === ultima?.etapa);

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col gap-4 p-6 md:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Conversas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Simulador: você é o lead, a Clara responde com IA de verdade. Nada é enviado a ninguém.
          </p>
        </div>
        <button onClick={reiniciar} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium hover:bg-accent">
          <RotateCcw className="h-4 w-4" /> Nova conversa
        </button>
      </header>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(CANAIS_CRM) as CanalLead[]).map((c) => (
          <button key={c} onClick={() => { setCanal(c); reiniciar(); }}
            className={cn("rounded-full border px-3 py-1 text-xs font-semibold", canal === c ? "border-foreground bg-card" : "border-border text-muted-foreground")}>
            {CANAIS_CRM[c].rotulo}
          </button>
        ))}
        <span className="mx-1 w-px bg-border" />
        {(["entrada", "frio"] as const).map((o) => (
          <button key={o} onClick={() => { setOrigem(o); reiniciar(); }}
            className={cn("rounded-full border px-3 py-1 text-xs font-semibold", origem === o ? "border-foreground bg-card" : "border-border text-muted-foreground")}>
            {o === "entrada" ? "Lead que chegou" : "Abordagem a frio"}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[1fr_300px]">
        <section className="flex min-h-[420px] flex-col rounded-2xl border border-border bg-card shadow-card">
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {msgs.length === 0 && (
              <p className="mx-auto mt-16 max-w-sm text-center text-sm text-muted-foreground">
                {origem === "entrada"
                  ? "Escreva a primeira mensagem do lead, por exemplo: “Oi, vi o perfil de vocês, como funciona?”"
                  : "Na abordagem a frio, escreva a resposta do lead à mensagem da Clara, ou comece com “Quem é você?”."}
              </p>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={cn("flex", m.papel === "lead" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm",
                  m.papel === "lead" ? "bg-primary text-primary-foreground" : "bg-secondary")}>
                  {m.texto}
                </div>
              </div>
            ))}
            {lendo && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Clara está escrevendo…</div>}
            {erro && (
              <div className="rounded-lg border border-erro/30 bg-erro/10 p-3 text-sm text-erro">
                {erro}{" "}
                {msgs.length > 0 && msgs[msgs.length - 1]?.papel === "lead" && (
                  <button className="font-semibold underline" onClick={() => void enviar(msgs)}>Tentar de novo</button>
                )}
              </div>
            )}
            <div ref={fim} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); mandar(); }} className="flex gap-2 border-t border-border p-3">
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva como o lead…"
              className="h-10 flex-1 rounded-lg border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring" />
            <button type="submit" disabled={lendo || !texto.trim()} aria-label="Enviar"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-40">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>

        <aside className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-card">
          <p className="eyebrow">O que a Clara entendeu</p>
          {!ultima ? (
            <p className="text-sm text-muted-foreground">Depois da primeira resposta, aparece aqui a leitura do lead.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <SeloCanal canal={canal} />
                <SeloTemperatura t={ultima.temperatura} />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Etapa no funil</p>
                <p className="mt-1 inline-flex items-center gap-2 text-sm font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: etapa?.cor }} />
                  {etapa?.rotulo}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Passar para uma pessoa?</p>
                <p className={cn("mt-1 text-sm font-semibold", ultima.passar_humano && "text-erro")}>{ultima.passar_humano ? "Sim" : "Ainda não"}</p>
              </div>
              {ultima.motivo && (
                <div>
                  <p className="text-xs text-muted-foreground">Leitura</p>
                  <p className="mt-1 text-sm">{ultima.motivo}</p>
                </div>
              )}
              <p className="border-t border-border pt-3 text-[11px] text-muted-foreground">Respondeu: {ultima.modelo}</p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
