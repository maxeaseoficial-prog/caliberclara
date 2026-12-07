// SDR Kit · CRM: uma pista translúcida por etapa do funil, arrastar para mudar de etapa, filtros e
// detalhe do lead em Sheet de vidro.
import { useEffect, useMemo, useState, type DragEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Hand, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, PageHeader, Pill } from "@/components/ui-kit";
import { CartaoLead } from "@/components/crm/CartaoLead";
import { DetalheLead } from "@/components/crm/DetalheLead";
import { banco, lerTudo, mensagemDeErro } from "@/lib/banco";
import { semAcento } from "@/lib/normalizar";
import { cn } from "@/lib/utils";
import { ETAPAS, TEMPERATURAS, rotuloEtapa, type Etapa, type Temperatura } from "@/types/crm";
import type { Lead } from "@/types/sdr";

export const Route = createFileRoute("/_app/crm")({
  head: () => ({ meta: [{ title: "CRM · SDR Kit" }] }),
  component: CRM,
});

const CHAVE = ["leads"] as const;
const TODAS = "__todas__";
const ATUALIZAR_A_CADA_MS = 30_000;

async function lerLeads(): Promise<Lead[]> {
  return lerTudo<Lead>((de, ate) =>
    banco
      .from("leads")
      .select("*")
      .order("ultima_mensagem_em", { ascending: false, nullsFirst: false })
      .range(de, ate),
  );
}

function CRM() {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [temperatura, setTemperatura] = useState<string>(TODAS);
  const [soHumano, setSoHumano] = useState(false);
  const [leadAbertoId, setLeadAbertoId] = useState<string | null>(null);
  const [colunaAlvo, setColunaAlvo] = useState<Etapa | null>(null);

  const {
    data: leads,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: CHAVE,
    queryFn: lerLeads,
    refetchInterval: ATUALIZAR_A_CADA_MS,
  });

  useEffect(() => {
    const canal = banco
      .channel("crm-leads")
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, () => {
        void qc.invalidateQueries({ queryKey: CHAVE });
      })
      .subscribe();
    return () => {
      void banco.removeChannel(canal);
    };
  }, [qc]);

  const visiveis = useMemo(() => {
    const termo = semAcento(busca);
    return (leads ?? []).filter((l) => {
      if (temperatura !== TODAS && l.temperatura !== temperatura) return false;
      if (soHumano && !l.atendimento_humano) return false;
      if (!termo) return true;
      const alvo = semAcento(
        [l.nome, l.nome_whatsapp, l.telefone, l.produto_interesse, l.cidade]
          .filter(Boolean)
          .join(" "),
      );
      return alvo.includes(termo);
    });
  }, [leads, busca, temperatura, soHumano]);

  const porEtapa = useMemo(() => {
    const mapa = new Map<Etapa, Lead[]>(ETAPAS.map((e) => [e.valor, []]));
    for (const l of visiveis) mapa.get(l.etapa as Etapa)?.push(l);
    return mapa;
  }, [visiveis]);

  const leadAberto = useMemo(
    () => (leads ?? []).find((l) => l.id === leadAbertoId) ?? null,
    [leads, leadAbertoId],
  );
  const precisamDeHumano = (leads ?? []).filter((l) => l.atendimento_humano).length;

  async function moverLead(lead: Lead, novaEtapa: Etapa) {
    const anterior = lead.etapa;
    if (anterior === novaEtapa) return;
    const listaAnterior = qc.getQueryData<Lead[]>(CHAVE);
    qc.setQueryData<Lead[]>(CHAVE, (lista) =>
      (lista ?? []).map((l) => (l.id === lead.id ? { ...l, etapa: novaEtapa } : l)),
    );

    const { error: erroLead } = await banco
      .from("leads")
      .update({ etapa: novaEtapa })
      .eq("id", lead.id);
    if (erroLead) {
      qc.setQueryData(CHAVE, listaAnterior);
      toast.error(`Não foi possível mover: ${mensagemDeErro(erroLead)}`);
      return;
    }
    const { error: erroEvento } = await banco.from("lead_eventos").insert({
      lead_id: lead.id,
      tipo: "etapa_alterada",
      descricao: `Etapa alterada de ${rotuloEtapa(anterior)} para ${rotuloEtapa(novaEtapa)} pelo vendedor`,
      dados: { anterior, novo: novaEtapa, por: "vendedor" },
    });
    if (erroEvento) toast.error("O lead foi movido, mas o histórico não registrou a mudança.");
    void qc.invalidateQueries({ queryKey: ["lead_eventos", lead.id] });
  }

  function comecarArrastar(e: DragEvent<HTMLElement>, lead: Lead) {
    e.dataTransfer.setData("text/plain", lead.id);
    e.dataTransfer.effectAllowed = "move";
  }

  function soltar(e: DragEvent<HTMLElement>, etapa: Etapa) {
    e.preventDefault();
    setColunaAlvo(null);
    const id = e.dataTransfer.getData("text/plain");
    const lead = (leads ?? []).find((l) => l.id === id);
    if (lead) void moverLead(lead, etapa);
  }

  const semLeads = !isError && !isLoading && (leads ?? []).length === 0;

  return (
    <div className="animate-surgir flex h-full flex-col">
      <div className="space-y-5 px-6 pt-6">
        <PageHeader
          eyebrow="Operação"
          titulo="CRM"
          descricao="Arraste um lead para mudar a etapa. Clique para ver a ficha e o histórico."
          acoes={
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Users className="h-4 w-4" aria-hidden />
              <span className="num font-mono">
                {visiveis.length} de {(leads ?? []).length}
              </span>
              {precisamDeHumano > 0 && (
                <Pill tom="humano" ponto>
                  <Hand className="h-3 w-3" aria-hidden />
                  {precisamDeHumano} precisa{precisamDeHumano === 1 ? "" : "m"} de você
                </Pill>
              )}
            </div>
          }
        />

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, telefone ou produto"
              className="pl-9"
              aria-label="Buscar lead"
            />
          </div>
          <Select value={temperatura} onValueChange={setTemperatura}>
            <SelectTrigger className="w-48" aria-label="Filtrar por temperatura">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODAS}>Todas as temperaturas</SelectItem>
              {(Object.keys(TEMPERATURAS) as Temperatura[]).map((t) => (
                <SelectItem key={t} value={t}>
                  {TEMPERATURAS[t].rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground/90">
            <Checkbox
              id="so-humano"
              checked={soHumano}
              onCheckedChange={(v) => setSoHumano(v === true)}
            />
            Só quem precisa de humano
          </label>
        </div>
      </div>

      {isError && (
        <p className="px-6 pt-4 text-sm text-erro">
          Não foi possível carregar os leads. {mensagemDeErro(error)}
        </p>
      )}

      {semLeads && (
        <div className="px-6 pt-6">
          <EmptyState
            titulo="Nenhum lead ainda"
            descricao="Conecte o WhatsApp em Configurações. Cada conversa nova vira um cartão aqui, na coluna Novo."
          />
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto px-6 pb-6 pt-5">
        {ETAPAS.map((etapa) => {
          const cartoes = porEtapa.get(etapa.valor) ?? [];
          const alvo = colunaAlvo === etapa.valor;
          return (
            <section
              key={etapa.valor}
              aria-label={etapa.rotulo}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (colunaAlvo !== etapa.valor) setColunaAlvo(etapa.valor);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setColunaAlvo(null);
              }}
              onDrop={(e) => soltar(e, etapa.valor)}
              className={cn(
                "flex w-72 shrink-0 flex-col rounded-lg bg-input/60 ring-1 ring-inset ring-border transition-[background-color,box-shadow] duration-150",
                alvo && "bg-primary/8 ring-primary/40",
              )}
            >
              <div className="flex items-center justify-between px-3 pb-2 pt-3">
                <h2 className="text-[13px] font-medium text-foreground/90">{etapa.rotulo}</h2>
                <Pill tom={cartoes.length > 0 ? "primario" : "neutro"} tamanho="sm">
                  <span className="num font-mono">{cartoes.length}</span>
                </Pill>
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                {isLoading && <Skeleton className="h-24 w-full" />}
                {!isLoading && cartoes.length === 0 && (
                  <p
                    className={cn(
                      "rounded-md border border-dashed border-border-forte px-3 py-6 text-center text-xs text-muted-foreground transition-colors",
                      alvo && "border-primary/50 text-primary",
                    )}
                  >
                    {alvo ? "Solte aqui" : "Vazio"}
                  </p>
                )}
                {cartoes.map((lead) => (
                  <CartaoLead
                    key={lead.id}
                    lead={lead}
                    aoAbrir={() => setLeadAbertoId(lead.id)}
                    aoComecarArrastar={(e) => comecarArrastar(e, lead)}
                    aoTerminarArrastar={() => setColunaAlvo(null)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <DetalheLead
        lead={leadAberto}
        aoFechar={() => setLeadAbertoId(null)}
        aoAlterar={() => void qc.invalidateQueries({ queryKey: CHAVE })}
      />
    </div>
  );
}
