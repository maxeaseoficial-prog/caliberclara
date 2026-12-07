// Cáliber Clara · CRM interativo: funil por etapa (arrastar), borda = temperatura, selo = canal.
import { useMemo, useState, type DragEvent } from "react";
import { Instagram, Linkedin, MessageCircle, Search, X, Flame, Sun, Snowflake } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CANAIS_CRM,
  ETAPAS_CRM,
  TEMPERATURAS_CRM,
  type CanalLead,
  type EtapaLead,
  type LeadCrm,
  type TemperaturaLead,
} from "@/lib/crm-visual";

const ICONE_CANAL = { instagram: Instagram, whatsapp: MessageCircle, linkedin: Linkedin };
const ICONE_TEMP = { frio: Snowflake, morno: Sun, quente: Flame };

export function SeloCanal({ canal, mostrarNome = true }: { canal: CanalLead; mostrarNome?: boolean }) {
  const c = CANAIS_CRM[canal];
  const Icone = ICONE_CANAL[canal];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ backgroundColor: c.fundo, color: c.cor }}
    >
      <Icone className="h-3 w-3" aria-hidden />
      {mostrarNome && c.rotulo}
    </span>
  );
}

export function SeloTemperatura({ t }: { t: TemperaturaLead }) {
  const x = TEMPERATURAS_CRM[t];
  const Icone = ICONE_TEMP[t];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ backgroundColor: x.fundo, color: x.texto }}
    >
      <Icone className="h-3 w-3" aria-hidden />
      {x.rotulo}
    </span>
  );
}

function Cartao({
  lead, aberto, aoAbrir, aoArrastar,
}: { lead: LeadCrm; aberto: boolean; aoAbrir: () => void; aoArrastar: (e: DragEvent) => void }) {
  const t = TEMPERATURAS_CRM[lead.temperatura];
  return (
    <button
      type="button"
      draggable
      onDragStart={aoArrastar}
      onClick={aoAbrir}
      style={{ borderColor: t.borda }}
      className={cn(
        "w-full cursor-grab rounded-xl border-2 bg-card p-3 text-left shadow-card transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-suave active:cursor-grabbing",
        aberto && "ring-2 ring-ouro",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="truncate text-sm font-semibold">{lead.nome}</p>
        <SeloTemperatura t={lead.temperatura} />
      </div>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">{lead.cargo} · {lead.empresa}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <SeloCanal canal={lead.canal} />
        <span className="text-[11px] text-muted-foreground">{lead.ultima}</span>
      </div>
      <p className="mt-2 truncate border-t border-border pt-2 text-[11px] text-muted-foreground">
        Próximo: <span className="font-medium text-foreground">{lead.proximaAcao}</span>
      </p>
    </button>
  );
}

function Detalhe({
  lead, aoFechar, aoMudar,
}: { lead: LeadCrm; aoFechar: () => void; aoMudar: (p: Partial<LeadCrm>) => void }) {
  return (
    <aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-md flex-col border-l border-border bg-card shadow-modal">
      <div className="flex items-start justify-between gap-3 border-b border-border p-5">
        <div className="min-w-0">
          <h2 className="titulo-secao truncate">{lead.nome}</h2>
          <p className="text-sm text-muted-foreground">{lead.cargo} · {lead.empresa}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <SeloCanal canal={lead.canal} />
            <SeloTemperatura t={lead.temperatura} />
            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold">
              {lead.origem === "entrada" ? "Entrada" : "Abordagem a frio"}
            </span>
          </div>
        </div>
        <button onClick={aoFechar} aria-label="Fechar" className="rounded-md p-1.5 hover:bg-accent">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto p-5">
        <section>
          <p className="eyebrow">Etapa</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ETAPAS_CRM.map((e) => (
              <button
                key={e.id}
                onClick={() => aoMudar({ etapa: e.id })}
                className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  lead.etapa === e.id ? "text-white" : "bg-card hover:bg-accent")}
                style={lead.etapa === e.id ? { backgroundColor: e.cor, borderColor: e.cor } : { borderColor: e.cor, color: e.cor }}
              >
                {e.rotulo}
              </button>
            ))}
          </div>
        </section>
        <section>
          <p className="eyebrow">Temperatura</p>
          <div className="mt-2 flex gap-2">
            {(Object.keys(TEMPERATURAS_CRM) as TemperaturaLead[]).map((t) => (
              <button
                key={t}
                onClick={() => aoMudar({ temperatura: t })}
                style={{ borderColor: TEMPERATURAS_CRM[t].borda, backgroundColor: lead.temperatura === t ? TEMPERATURAS_CRM[t].fundo : undefined }}
                className="flex-1 rounded-lg border-2 py-1.5 text-xs font-semibold"
              >
                {TEMPERATURAS_CRM[t].rotulo}
              </button>
            ))}
          </div>
        </section>
        <section>
          <p className="eyebrow">Resumo da Clara</p>
          <p className="mt-2 text-sm">{lead.resumo}</p>
          <p className="mt-3 text-sm"><span className="text-muted-foreground">Contato: </span>{lead.contato}</p>
          <p className="mt-1 text-sm"><span className="text-muted-foreground">Próxima ação: </span><b>{lead.proximaAcao}</b></p>
        </section>
        <section>
          <p className="eyebrow">Histórico</p>
          <ol className="mt-2 space-y-3 border-l-2 border-border pl-4">
            {lead.historico.map((h, i) => (
              <li key={i} className="relative text-sm">
                <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-ouro" />
                <p>{h.texto}</p>
                <p className="text-[11px] text-muted-foreground">{h.quando}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </aside>
  );
}

export function CrmInterativo({ inicial }: { inicial: LeadCrm[] }) {
  const [leads, setLeads] = useState(inicial);
  const [canal, setCanal] = useState<CanalLead | "todos">("todos");
  const [temp, setTemp] = useState<TemperaturaLead | "todas">("todas");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<EtapaLead | null>(null);

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return leads.filter((l) =>
      (canal === "todos" || l.canal === canal) &&
      (temp === "todas" || l.temperatura === temp) &&
      (!q || `${l.nome} ${l.empresa} ${l.cargo}`.toLowerCase().includes(q)));
  }, [leads, canal, temp, busca]);

  const mudar = (id: string, p: Partial<LeadCrm>) =>
    setLeads((ls) => ls.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const contar = (c: CanalLead | "todos") => leads.filter((l) => c === "todos" || l.canal === c).length;
  const leadAberto = leads.find((l) => l.id === aberto) ?? null;

  const abas: { id: CanalLead | "todos"; rotulo: string }[] = [
    { id: "todos", rotulo: "Todos" },
    { id: "instagram", rotulo: "Instagram" },
    { id: "whatsapp", rotulo: "WhatsApp" },
    { id: "linkedin", rotulo: "LinkedIn" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 border-b border-border text-sm">
          {abas.map((a) => (
            <button key={a.id} onClick={() => setCanal(a.id)}
              className={cn("-mb-px border-b-2 px-3 py-2", canal === a.id ? "border-ouro font-semibold" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {a.rotulo} <span className="num ml-1 text-xs text-muted-foreground">{contar(a.id)}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["todas", "frio", "morno", "quente"] as const).map((t) => (
            <button key={t} onClick={() => setTemp(t)}
              style={t !== "todas" && temp === t ? { backgroundColor: TEMPERATURAS_CRM[t].fundo, borderColor: TEMPERATURAS_CRM[t].borda } : undefined}
              className={cn("rounded-full border px-3 py-1 text-xs font-semibold", temp === t ? "border-foreground" : "border-border text-muted-foreground")}>
              {t === "todas" ? "Todas" : TEMPERATURAS_CRM[t].rotulo}
            </button>
          ))}
          <label className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar lead"
              className="h-8 w-44 rounded-lg border border-border bg-card pl-8 pr-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          </label>
        </div>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-3">
        {ETAPAS_CRM.map((e) => {
          const col = visiveis.filter((l) => l.etapa === e.id);
          return (
            <section key={e.id}
              onDragOver={(ev) => { ev.preventDefault(); setAlvo(e.id); }}
              onDragLeave={() => setAlvo((a) => (a === e.id ? null : a))}
              onDrop={(ev) => { ev.preventDefault(); const id = ev.dataTransfer.getData("text/plain"); if (id) mudar(id, { etapa: e.id }); setAlvo(null); }}
              className={cn("w-[272px] shrink-0 rounded-2xl border border-border bg-secondary/60 p-2.5 transition-colors", alvo === e.id && "bg-ouro/20")}>
              <header className="mb-2.5 px-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: e.cor }} />
                  <h3 className="text-sm font-bold">{e.rotulo}</h3>
                  <span className="num ml-auto rounded-full bg-card px-2 text-xs font-semibold">{col.length}</span>
                </div>
                <div className="mt-2 h-1 rounded-full" style={{ backgroundColor: e.cor }} />
                <p className="mt-1.5 text-[11px] text-muted-foreground">{e.ajuda}</p>
              </header>
              <div className="min-h-24 space-y-2">
                {col.map((l) => (
                  <Cartao key={l.id} lead={l} aberto={aberto === l.id} aoAbrir={() => setAberto(l.id)}
                    aoArrastar={(ev) => ev.dataTransfer.setData("text/plain", l.id)} />
                ))}
                {col.length === 0 && <p className="rounded-xl border border-dashed border-border-forte p-4 text-center text-xs text-muted-foreground">Solte um lead aqui</p>}
              </div>
            </section>
          );
        })}
      </div>

      {leadAberto && <Detalhe lead={leadAberto} aoFechar={() => setAberto(null)} aoMudar={(p) => mudar(leadAberto.id, p)} />}
    </div>
  );
}
