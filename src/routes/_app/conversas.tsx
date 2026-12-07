// SDR Kit · tela Conversas: lista de leads à esquerda, conversa à direita,
// aba Simulador para falar com a Lia sem celular. Lead e aba ficam na URL
// (?lead=…&aba=simulador) para o link ser compartilhável.
import { useCallback, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui-kit/EmptyState";
import { ListaLeads } from "@/components/conversas/ListaLeads";
import { PainelConversa } from "@/components/conversas/PainelConversa";
import { Simulador } from "@/components/conversas/Simulador";
import { useLeads } from "@/hooks/useLeads";

export interface BuscaConversas {
  lead?: string;
  aba?: "conversas" | "simulador";
}

export const Route = createFileRoute("/_app/conversas")({
  head: () => ({ meta: [{ title: "Conversas · SDR Kit" }] }),
  validateSearch: (busca: Record<string, unknown>): BuscaConversas => {
    const lead = busca["lead"];
    const aba = busca["aba"];
    return {
      ...(typeof lead === "string" && lead ? { lead } : {}),
      ...(aba === "simulador" || aba === "conversas" ? { aba } : {}),
    };
  },
  component: Conversas,
});

function Vazio() {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <EmptyState
        compacto
        className="w-full max-w-sm border-0 bg-transparent"
        titulo="Escolha uma conversa"
        descricao="Clique em um cliente à esquerda para ler e responder."
      />
    </div>
  );
}

/** `null` remove o parâmetro da URL; ausente mantém o valor atual. */
interface MudancaDeBusca {
  lead?: string | null;
  aba?: "simulador" | null;
}

function Conversas() {
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();
  const aba = busca.aba === "simulador" ? "simulador" : "conversas";
  const leadId = busca.lead ?? null;
  const { leads, carregando, erro, recarregar } = useLeads();
  const lead = useMemo(() => leads.find((l) => l.id === leadId) ?? null, [leads, leadId]);

  const mudarBusca = useCallback(
    (mudancas: MudancaDeBusca) => {
      void navigate({
        replace: true,
        search: (anterior) => {
          const leadNovo = mudancas.lead === undefined ? anterior.lead : mudancas.lead;
          const abaNova = mudancas.aba === undefined ? anterior.aba : mudancas.aba;
          return {
            ...(leadNovo ? { lead: leadNovo } : {}),
            ...(abaNova === "simulador" ? { aba: abaNova } : {}),
          };
        },
      });
    },
    [navigate],
  );

  return (
    <div className="animate-surgir flex h-[calc(100dvh-var(--altura-topo,0px))] min-h-[480px] flex-col">
      <Tabs
        value={aba}
        onValueChange={(v) => mudarBusca({ aba: v === "simulador" ? "simulador" : null })}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-6">
          <div>
            <p className="eyebrow">Operação</p>
            <h1 className="titulo-pagina mt-1">Conversas</h1>
          </div>
          <TabsList>
            <TabsTrigger value="conversas">Conversas</TabsTrigger>
            <TabsTrigger value="simulador">Simulador</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="conversas" className="min-h-0 flex-1 p-6 pt-4">
          <div className="vidro grid h-full min-h-0 grid-rows-[minmax(0,1fr)] overflow-hidden rounded-lg md:grid-cols-[340px_minmax(0,1fr)]">
            <div
              className={`min-h-0 md:border-r md:border-border ${lead ? "hidden md:block" : ""}`}
            >
              <ListaLeads
                leads={leads}
                selecionado={leadId}
                carregando={carregando}
                erro={erro}
                aoSelecionar={(id) => mudarBusca({ lead: id })}
              />
            </div>
            <div className={`min-h-0 ${lead ? "" : "hidden md:block"}`}>
              {lead ? (
                <PainelConversa
                  key={lead.id}
                  lead={lead}
                  aoAtualizarLead={() => void recarregar()}
                  aoVoltar={() => mudarBusca({ lead: null })}
                />
              ) : (
                <Vazio />
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="simulador" className="min-h-0 flex-1 p-6 pt-4">
          <Simulador />
        </TabsContent>
      </Tabs>
    </div>
  );
}
