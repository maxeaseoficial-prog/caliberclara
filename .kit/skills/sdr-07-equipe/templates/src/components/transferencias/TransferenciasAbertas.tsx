// SDR Kit · lista das transferências em andamento (aberta ou assumida) para o Painel.
// Lê `rpc('transferencias_abertas')` com realtime em `transferencias`; cada item leva à conversa.
import { Link } from "@tanstack/react-router";
import { ChevronRight, Hand, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, Pill, Superficie } from "@/components/ui-kit";
import {
  useEstadoEquipe,
  useInvalidarEquipe,
  useRealtime,
  useToastDeLeitura,
  useTransferenciasAbertas,
} from "@/components/equipe/useEquipe";
import { AVISO_ETAPA_7 } from "@/lib/equipe";
import { relativo, telefoneBonito } from "@/lib/formatar";
import type { TransferenciaAberta } from "@/types/equipe";
import { ROTULO_STATUS_TRANSFERENCIA } from "@/types/equipe";

const ATUALIZAR_A_CADA_MS = 60_000;

function ItemTransferencia({ t }: { t: TransferenciaAberta }) {
  const nome = t.lead_nome?.trim() || telefoneBonito(t.telefone) || "Sem nome";
  const contexto = [t.gatilho_nome, t.motivo].filter(Boolean).join(" · ") || "Transferência manual";
  const quando = relativo(t.criado_em);
  return (
    <li>
      <Link
        to="/conversas"
        search={{ lead: t.lead_id }}
        className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-accent/60"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium">{nome}</p>
            <Pill tom={t.vendedor_nome ? "humano" : "neutro"} tamanho="sm" ponto>
              {t.vendedor_nome ?? "sem vendedor"}
            </Pill>
            <Pill tom="neutro" tamanho="sm">
              {ROTULO_STATUS_TRANSFERENCIA[t.status]}
            </Pill>
          </div>
          <p className="truncate text-sm text-muted-foreground">{contexto}</p>
          {t.briefing_resumo && (
            <p className="truncate text-xs text-muted-foreground/80">{t.briefing_resumo}</p>
          )}
        </div>
        {quando && <span className="shrink-0 text-xs text-muted-foreground">{quando}</span>}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

export function TransferenciasAbertas() {
  const { data: estado } = useEstadoEquipe();
  const publicado = estado?.publicado ?? false;
  const consulta = useTransferenciasAbertas(ATUALIZAR_A_CADA_MS);
  const invalidar = useInvalidarEquipe();
  useRealtime("transferencias", publicado, () => void invalidar.transferencias());
  useToastDeLeitura(consulta.data, "Transferências");

  const lista = consulta.data?.ok ? consulta.data.itens : [];
  const ausente = consulta.data ? !consulta.data.ok && consulta.data.ausente : false;

  return (
    <section aria-labelledby="transferencias-abertas" className="space-y-3">
      <div className="flex items-center gap-2">
        <Hand className="h-5 w-5 text-humano" aria-hidden />
        <h2 id="transferencias-abertas" className="titulo-secao">
          Transferências abertas
        </h2>
        {lista.length > 0 && (
          <Pill tom="humano" tamanho="sm">
            {lista.length}
          </Pill>
        )}
      </div>

      {consulta.isLoading ? (
        <Skeleton className="h-20 w-full" />
      ) : ausente ? (
        <EmptyState
          compacto
          titulo="Transferências chegam na etapa 7"
          descricao={AVISO_ETAPA_7}
          acao={
            <Button asChild variant="outline" size="sm">
              <Link to="/equipe">
                <Users className="mr-2 h-4 w-4" aria-hidden />
                Abrir Equipe
              </Link>
            </Button>
          }
        />
      ) : lista.length === 0 ? (
        <EmptyState
          compacto
          titulo="Nenhuma transferência aberta"
          descricao="A atendente chama alguém quando um gatilho disparar."
          acao={
            <Button asChild variant="outline" size="sm">
              <Link to="/equipe">
                <Users className="mr-2 h-4 w-4" aria-hidden />
                Ver equipe e gatilhos
              </Link>
            </Button>
          }
        />
      ) : (
        <Superficie semPadding>
          <ul className="divide-y divide-border">
            {lista.map((t) => (
              <ItemTransferencia key={t.id} t={t} />
            ))}
          </ul>
        </Superficie>
      )}
    </section>
  );
}

export default TransferenciasAbertas;
