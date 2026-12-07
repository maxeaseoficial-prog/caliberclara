// SDR Kit · Painel: os números do dia como instrumentos e quem precisa de humano agora
// (função painel-resumo). O contrato da função está em types/painel.ts; `normalizarResumo`
// garante que nada aqui leia campo ausente.
// `?configurar=1` abre o assistente de configuração inicial (o modal vive no AppLayout).
// A etapa 7 (Equipe) acrescenta <TransferenciasAbertas /> depois de "Precisa de você".
import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BadgeDollarSign,
  ChevronRight,
  Flame,
  Hand,
  RefreshCw,
  Settings,
  Snowflake,
  Sun,
  Timer,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, PageHeader, Pill, Superficie, Tile } from "@/components/ui-kit";
import { banco, mensagemDeErro } from "@/lib/banco";
import { duracao, moeda, relativo, telefoneBonito } from "@/lib/formatar";
import { lerErroFuncao } from "@/lib/plataforma";
import { normalizarResumo, type ResumoPainel } from "@/types/painel";

export interface BuscaPainel {
  /** 1 abre o assistente de configuração inicial por cima do Painel. */
  configurar?: 1;
}

export const Route = createFileRoute("/_app/painel")({
  head: () => ({ meta: [{ title: "Painel · SDR Kit" }] }),
  validateSearch: (busca: Record<string, unknown>): BuscaPainel => {
    const v = busca["configurar"];
    return v === 1 || v === "1" || v === true || v === "true" ? { configurar: 1 } : {};
  },
  component: Painel,
});

const ATUALIZAR_A_CADA_MS = 60_000;

async function lerResumo(): Promise<ResumoPainel> {
  const { data, error } = await banco.functions.invoke("painel-resumo", { body: {} });
  if (error) throw new Error(await lerErroFuncao(error, data));
  const resumo = normalizarResumo(data);
  if (!resumo.ok) throw new Error(resumo.erro ?? "A função painel-resumo respondeu com erro.");
  return resumo;
}

function tomDaTemperatura(t: string | null | undefined): "quente" | "morno" | "frio" {
  return t === "quente" || t === "morno" ? t : "frio";
}

function PrecisaDeVoce({ resumo }: { resumo: ResumoPainel }) {
  const lista = resumo.precisa_de_humano ?? [];
  return (
    <section aria-labelledby="precisa-humano" className="space-y-3">
      <div className="flex items-center gap-2">
        <Hand className="h-4 w-4 text-humano" aria-hidden />
        <h2 id="precisa-humano" className="titulo-secao">
          Precisa de você
        </h2>
        {lista.length > 0 && (
          <Pill tom="humano" ponto>
            {lista.length}
          </Pill>
        )}
      </div>
      {lista.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma conversa esperando por você. A Lia está dando conta.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {lista.map((l) => {
            const nome = l.nome?.trim() || telefoneBonito(l.telefone) || "Sem nome";
            const quando = relativo(l.ultima_mensagem_em);
            return (
              <li key={l.id}>
                <Link
                  to="/conversas"
                  search={{ lead: l.id }}
                  className="group relative flex h-full items-start gap-3 overflow-hidden rounded-lg border border-humano/25 bg-humano/8 p-4 shadow-realce transition-[background-color,border-color] duration-150 hover:border-humano/40 hover:bg-humano/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  <span
                    aria-hidden
                    className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r-full bg-humano shadow-[0_0_12px_var(--color-humano)]"
                  />
                  <div className="min-w-0 flex-1 pl-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium">{nome}</p>
                      <Pill tom={tomDaTemperatura(l.temperatura)} tamanho="sm">
                        {tomDaTemperatura(l.temperatura) === "quente"
                          ? "Quente"
                          : tomDaTemperatura(l.temperatura) === "morno"
                            ? "Morno"
                            : "Frio"}
                      </Pill>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {l.motivo?.trim() || "Pediu para falar com uma pessoa"}
                    </p>
                    <p className="num mt-2 font-mono text-[11px] text-muted-foreground">
                      {quando || "sem hora"}
                      {l.nome?.trim() && l.telefone ? ` · ${telefoneBonito(l.telefone)}` : ""}
                    </p>
                  </div>
                  <ChevronRight
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                    aria-hidden
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function SemLeadsAinda() {
  return (
    <EmptyState
      titulo="Nenhum lead chegou ainda"
      descricao="Conecte o WhatsApp em Configurações para os leads começarem a chegar. Depois disso, cada conversa nova aparece aqui e no CRM."
      acao={
        <Button asChild>
          <Link to="/configuracoes" search={{ aba: "whatsapp" }}>
            <Settings aria-hidden />
            Abrir Configurações
          </Link>
        </Button>
      }
    />
  );
}

function Carregando() {
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[108px]" />
        ))}
      </div>
      <Skeleton className="h-28 w-full" />
    </div>
  );
}

function Painel() {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["painel-resumo"],
    queryFn: lerResumo,
    refetchInterval: ATUALIZAR_A_CADA_MS,
    retry: 1,
  });

  useEffect(() => {
    if (isError) toast.error(`Não foi possível montar o resumo: ${mensagemDeErro(error)}`);
  }, [isError, error]);

  const temperatura = data?.leads_por_temperatura;
  const totalLeads = temperatura?.total ?? 0;
  const primeira = data?.primeira_resposta;
  const pedidos = data?.pedidos_mes;

  return (
    <div className="animate-surgir mx-auto max-w-6xl space-y-8 p-6">
      <PageHeader
        eyebrow="Operação"
        titulo="Painel"
        descricao="O que está acontecendo com as suas vendas agora."
        acoes={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={isFetching ? "animate-spin" : ""} aria-hidden />
            Atualizar
          </Button>
        }
      />

      {isLoading && <Carregando />}

      {isError && (
        <Superficie className="border-erro/30 bg-erro/8">
          <p className="font-medium text-erro">Não conseguimos montar o resumo agora.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {mensagemDeErro(error, "Tente de novo em instantes.")} Clique em Atualizar para tentar
            de novo.
          </p>
        </Superficie>
      )}

      {data && temperatura && primeira && pedidos && (
        <>
          <section
            aria-label="Números do momento"
            className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6"
          >
            <Tile
              rotulo="Quentes"
              valor={temperatura.quente}
              tom="quente"
              icone={<Flame />}
              ajuda="Prontos para fechar"
            />
            <Tile
              rotulo="Mornos"
              valor={temperatura.morno}
              tom="morno"
              icone={<Sun />}
              ajuda="Em conversa"
            />
            <Tile
              rotulo="Frios"
              valor={temperatura.frio}
              tom="frio"
              icone={<Snowflake />}
              ajuda="Ainda sem sinal"
            />
            <Tile
              rotulo="Novos hoje"
              valor={data.novos_hoje}
              tom="primario"
              icone={<UserPlus />}
              ajuda={`${totalLeads} lead${totalLeads === 1 ? "" : "s"} no total`}
            />
            <Tile
              rotulo="1ª resposta"
              valor={primeira.media_segundos == null ? "—" : duracao(primeira.media_segundos)}
              icone={<Timer />}
              ajuda={
                primeira.leads_medidos > 0
                  ? `Média de ${primeira.leads_medidos} lead${primeira.leads_medidos === 1 ? "" : "s"} em ${primeira.dias} dias`
                  : `Sem conversas novas em ${primeira.dias} dias`
              }
            />
            <Tile
              rotulo="Pagos no mês"
              valor={pedidos.disponivel ? pedidos.quantidade : "—"}
              tom={pedidos.disponivel && pedidos.quantidade > 0 ? "primario" : "neutro"}
              icone={<BadgeDollarSign />}
              ajuda={pedidos.disponivel ? moeda(pedidos.total) : "Chega com a etapa Pedidos"}
            />
          </section>

          {totalLeads === 0 && data.novos_hoje === 0 ? (
            <SemLeadsAinda />
          ) : (
            <PrecisaDeVoce resumo={data} />
          )}
          {/* etapa 7 (Equipe): <TransferenciasAbertas /> entra aqui. */}
        </>
      )}
    </div>
  );
}
