// SDR Kit · painel lateral do lead (Sheet de vidro): ficha completa, ações e linha do tempo dos
// eventos num trilho vertical.
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Hand, MapPin, MessageSquare, Undo2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Pill } from "@/components/ui-kit/Pill";
import { ScoreAnel } from "@/components/ui-kit/ScoreAnel";
import { banco, mensagemDeErro } from "@/lib/banco";
import { dataHora, moeda, nomeDoLead, telefoneBonito } from "@/lib/formatar";
import { cn } from "@/lib/utils";
import {
  OBJECOES,
  SENTIMENTOS,
  TEMPERATURAS,
  rotuloEtapa,
  temperaturaDe,
  type LeadEvento,
} from "@/types/crm";
import type { Lead } from "@/types/sdr";
import { iconeDoEvento, resumoDoEvento, tituloDoEvento } from "./eventos";

const EVENTOS_NA_TELA = 100;

interface Props {
  lead: Lead | null;
  aoFechar: () => void;
  /** Chamado depois de alterar o lead (a lista recarrega). */
  aoAlterar?: () => void;
}

async function lerEventos(leadId: string): Promise<LeadEvento[]> {
  const { data, error } = await banco
    .from("lead_eventos")
    .select("*")
    .eq("lead_id", leadId)
    .order("criado_em", { ascending: false })
    .limit(EVENTOS_NA_TELA);
  if (error) throw error;
  return (data ?? []) as LeadEvento[];
}

function Fato({
  rotulo,
  valor,
  destaque,
  mono,
}: {
  rotulo: string;
  valor: string | null | undefined;
  destaque?: boolean;
  mono?: boolean;
}) {
  return (
    <div>
      <dt className="eyebrow">{rotulo}</dt>
      <dd
        className={cn(
          "mt-1 text-sm",
          destaque && "font-medium",
          mono && "num font-mono",
          !valor && "text-muted-foreground",
        )}
      >
        {valor || "—"}
      </dd>
    </div>
  );
}

function LinhaDoTempo({ leadId }: { leadId: string }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["lead_eventos", leadId],
    queryFn: () => lerEventos(leadId),
    refetchInterval: 15_000,
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }
  if (isError) return <p className="text-sm text-erro">Não foi possível carregar o histórico.</p>;
  if (!data || data.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nada registrado ainda. Cada ação do agente aparece aqui.
      </p>
    );
  }

  return (
    <ol className="relative space-y-5 border-l border-border-forte pl-6">
      {data.map((evento) => {
        const { icone: Icone, cor } = iconeDoEvento(evento.tipo);
        const resumo = resumoDoEvento(evento);
        return (
          <li key={evento.id} className="relative">
            <span
              className={cn(
                "absolute -left-[37px] top-0 flex h-6 w-6 items-center justify-center rounded-full bg-popover ring-1 ring-inset ring-border-forte",
                cor,
              )}
            >
              <Icone className="h-3.5 w-3.5" aria-hidden />
            </span>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-medium leading-5">
                {evento.descricao?.trim() || tituloDoEvento(evento.tipo)}
              </p>
              <time
                className="num shrink-0 font-mono text-[11px] text-muted-foreground"
                dateTime={evento.criado_em}
              >
                {dataHora(evento.criado_em)}
              </time>
            </div>
            {resumo && <p className="mt-0.5 break-words text-xs text-muted-foreground">{resumo}</p>}
          </li>
        );
      })}
    </ol>
  );
}

export function DetalheLead({ lead, aoFechar, aoAlterar }: Props) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [confirmando, setConfirmando] = useState(false);
  const [salvando, setSalvando] = useState(false);

  async function alternarNaoContatar() {
    if (!lead) return;
    const novo = !lead.nao_contatar;
    setSalvando(true);
    const { error } = await banco.from("leads").update({ nao_contatar: novo }).eq("id", lead.id);
    if (error) {
      setSalvando(false);
      toast.error(`Não foi possível salvar: ${mensagemDeErro(error)}`);
      return;
    }
    await banco.from("lead_eventos").insert({
      lead_id: lead.id,
      tipo: novo ? "nao_contatar" : "contato_liberado",
      descricao: novo
        ? "Marcado como não contatar pelo vendedor"
        : "Contato liberado pelo vendedor",
      dados: { por: "vendedor" },
    });
    setSalvando(false);
    setConfirmando(false);
    toast.success(
      novo ? "O agente e a régua não vão mais falar com este lead." : "Contato liberado.",
    );
    await qc.invalidateQueries({ queryKey: ["lead_eventos", lead.id] });
    aoAlterar?.();
  }

  const temperatura = lead ? TEMPERATURAS[temperaturaDe(lead.temperatura)] : null;

  return (
    <Sheet open={!!lead} onOpenChange={(aberto) => !aberto && aoFechar()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl">
        {lead && temperatura && (
          <>
            <SheetHeader className="space-y-4 border-b border-border-forte bg-input/40 p-6 pr-14">
              <div className="flex items-start gap-4">
                <ScoreAnel
                  valor={lead.score}
                  temperatura={temperatura.tom}
                  tamanho={56}
                  traco={4}
                />
                <div className="min-w-0 flex-1">
                  <p className="eyebrow">Lead</p>
                  <SheetTitle className="titulo-pagina truncate">{nomeDoLead(lead)}</SheetTitle>
                  <SheetDescription className="num font-mono">
                    {telefoneBonito(lead.telefone)}
                  </SheetDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Pill tom="neutro">{rotuloEtapa(lead.etapa)}</Pill>
                <Pill tom={temperatura.tom} ponto>
                  {temperatura.rotulo}
                </Pill>
                {lead.atendimento_humano && (
                  <Pill tom="humano">
                    <Hand className="h-3 w-3" aria-hidden />
                    Precisa de humano
                  </Pill>
                )}
                {lead.nao_contatar && (
                  <Pill tom="erro">
                    <Ban className="h-3 w-3" aria-hidden />
                    Não contatar
                  </Pill>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => void navigate({ to: "/conversas", search: { lead: lead.id } })}
                >
                  <MessageSquare aria-hidden />
                  Abrir conversa
                </Button>
                <Button variant="outline" onClick={() => setConfirmando(true)} disabled={salvando}>
                  {lead.nao_contatar ? (
                    <>
                      <Undo2 aria-hidden />
                      Liberar contato
                    </>
                  ) : (
                    <>
                      <Ban aria-hidden />
                      Marcar como não contatar
                    </>
                  )}
                </Button>
              </div>
            </SheetHeader>

            <div className="space-y-7 p-6">
              {lead.proxima_acao && (
                <div className="rounded-md border border-primary/30 bg-primary/10 p-3.5 shadow-realce">
                  <p className="eyebrow text-primary">Próxima ação</p>
                  <p className="mt-1 text-sm">{lead.proxima_acao}</p>
                </div>
              )}

              <section>
                <p className="eyebrow">Resumo da conversa</p>
                <p
                  className={cn(
                    "mt-1.5 whitespace-pre-wrap text-sm leading-[22px]",
                    !lead.resumo_ia && "text-muted-foreground",
                  )}
                >
                  {lead.resumo_ia || "O agente ainda não resumiu esta conversa."}
                </p>
              </section>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
                <Fato rotulo="Produto de interesse" valor={lead.produto_interesse} destaque />
                <Fato
                  rotulo="Valor potencial"
                  valor={lead.valor_potencial == null ? null : moeda(lead.valor_potencial)}
                  destaque
                  mono
                />
                <Fato
                  rotulo="Objeção"
                  valor={lead.objecao ? (OBJECOES[lead.objecao] ?? lead.objecao) : null}
                />
                <Fato
                  rotulo="Sentimento"
                  valor={lead.sentimento ? (SENTIMENTOS[lead.sentimento] ?? lead.sentimento) : null}
                />
                <div className="col-span-2">
                  <dt className="eyebrow">Cidade</dt>
                  <dd
                    className={cn(
                      "mt-1 flex items-center gap-1.5 text-sm",
                      !lead.cidade && "text-muted-foreground",
                    )}
                  >
                    {lead.cidade && (
                      <MapPin className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                    )}
                    {lead.cidade || "—"}
                  </dd>
                </div>
              </dl>

              <section>
                <h3 className="titulo-secao">Linha do tempo</h3>
                <div className="mt-4">
                  <LinhaDoTempo leadId={lead.id} />
                </div>
              </section>
            </div>
          </>
        )}
      </SheetContent>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {lead?.nao_contatar
                ? "Liberar contato com este lead?"
                : "Parar de falar com este lead?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {lead?.nao_contatar
                ? "O agente e a régua voltam a poder mandar mensagem para este número."
                : "O agente e a régua deixam de mandar mensagem para este número. Você ainda pode falar com ele pela tela de Conversas."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={alternarNaoContatar}>
              {lead?.nao_contatar ? "Liberar" : "Não contatar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
