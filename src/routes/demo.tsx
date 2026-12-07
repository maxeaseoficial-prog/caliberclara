// Cáliber Clara · prévia estática do visual (dados de exemplo, sem Supabase).
import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, Flame, Hand, MessageSquare, RefreshCw, Timer, UserPlus } from "lucide-react";
import { BarraLateral } from "@/components/layout/BarraLateral";
import { Pill } from "@/components/ui-kit";

export const Route = createFileRoute("/demo")({
  head: () => ({ meta: [{ title: "Prévia · Cáliber Clara" }] }),
  component: Demo,
});

const KPIS = [
  { r: "Leads novos", v: 18, i: UserPlus },
  { r: "Em conversa", v: 7, i: MessageSquare },
  { r: "Quentes", v: 3, i: Flame },
  { r: "Passados ao time", v: 2, i: Hand },
  { r: "Sem resposta", v: 5, i: Timer },
];

const CAMPANHAS = [
  { n: "Donos de clínica · Instagram", t: ["Ativa", "Instagram"], d: "Busca perfis de clínicas que postam sobre captação e abre conversa.", m: [42, 11, 3], u: "há 2 h" },
  { n: "Lojistas · WhatsApp", t: ["Ativa", "WhatsApp"], d: "Reativa contatos antigos com a régua de 5 dias.", m: [120, 34, 6], u: "há 20 min" },
];

function Demo() {
  return (
    <div className="flex h-screen">
      <BarraLateral nomeLoja="Cáliber" emailUsuario="leo@caliber.com" />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl space-y-6 p-8">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="titulo-pagina">Painel</h1>
              <p className="mt-1 text-sm text-muted-foreground">O que a Clara está fazendo com os seus leads agora.</p>
            </div>
            <div className="flex gap-2">
              <button className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium"><RefreshCw className="h-4 w-4" />Atualizar</button>
              <button className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground">Nova campanha</button>
            </div>
          </header>

          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {KPIS.map((k) => (
              <div key={k.r} className="rounded-xl border border-border bg-card p-4 shadow-card">
                <div className="flex items-center gap-2 text-xs text-muted-foreground"><k.i className="h-4 w-4" />{k.r}</div>
                <p className="num mt-2 text-3xl font-bold">{k.v}</p>
              </div>
            ))}
          </section>

          <div className="flex gap-1 border-b border-border text-sm">
            {["Ativas 2", "Pausadas 1", "Todas 3"].map((a, i) => (
              <span key={a} className={`-mb-px border-b-2 px-3 py-2 ${i === 0 ? "border-ouro font-semibold" : "border-transparent text-muted-foreground"}`}>{a}</span>
            ))}
          </div>

          <section className="grid gap-4 md:grid-cols-2">
            {CAMPANHAS.map((c) => (
              <article key={c.n} className="rounded-xl border border-border bg-card p-5 shadow-card">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="titulo-bloco">{c.n}</h3>
                  <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="mt-2 flex gap-2">
                  <Pill tom="neutro" tamanho="sm">{c.t[1]}</Pill>
                  <span className="inline-flex items-center rounded-full bg-sucesso/15 px-2 py-0.5 text-[11px] font-medium text-sucesso">{c.t[0]}</span>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{c.d}</p>
                <dl className="mt-4 grid grid-cols-3 gap-2">
                  {["Leads", "Respostas", "Agendados"].map((l, i) => (
                    <div key={l}><dd className="num text-xl font-bold">{c.m[i]}</dd><dt className="text-[11px] text-muted-foreground">{l}</dt></div>
                  ))}
                </dl>
                <p className="mt-4 text-[11px] text-muted-foreground">Última atividade {c.u}</p>
              </article>
            ))}
          </section>
        </div>
      </main>
    </div>
  );
}
