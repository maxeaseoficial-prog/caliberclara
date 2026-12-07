// SDR Kit · cartão do lead no kanban: temperatura na borda esquerda, anel de score, sentimento
// como ícone, primeira linha do resumo e sinal de humano.
import type { DragEvent, KeyboardEvent } from "react";
import { Angry, Ban, Frown, Hand, Meh, Smile, type LucideIcon } from "lucide-react";
import { Pill } from "@/components/ui-kit/Pill";
import { ScoreAnel } from "@/components/ui-kit/ScoreAnel";
import { nomeDoLead, primeiraLinha, relativo } from "@/lib/formatar";
import { cn } from "@/lib/utils";
import { SENTIMENTOS, TEMPERATURAS, temperaturaDe } from "@/types/crm";
import type { Lead } from "@/types/sdr";

const ICONE_SENTIMENTO: Record<string, { icone: LucideIcon; cor: string }> = {
  positivo: { icone: Smile, cor: "text-primary" },
  neutro: { icone: Meh, cor: "text-muted-foreground" },
  negativo: { icone: Frown, cor: "text-morno" },
  frustrado: { icone: Angry, cor: "text-erro" },
};

interface Props {
  lead: Lead;
  aoAbrir: () => void;
  aoComecarArrastar: (e: DragEvent<HTMLElement>) => void;
  aoTerminarArrastar: () => void;
}

export function CartaoLead({ lead, aoAbrir, aoComecarArrastar, aoTerminarArrastar }: Props) {
  const temperatura = TEMPERATURAS[temperaturaDe(lead.temperatura)];
  const sentimento = lead.sentimento ? ICONE_SENTIMENTO[lead.sentimento] : null;
  const resumo = primeiraLinha(lead.resumo_ia);
  const nome = nomeDoLead(lead);

  function teclas(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      aoAbrir();
    }
  }

  return (
    <article
      draggable
      onDragStart={aoComecarArrastar}
      onDragEnd={aoTerminarArrastar}
      onClick={aoAbrir}
      onKeyDown={teclas}
      role="button"
      tabIndex={0}
      aria-label={`${nome}, ${temperatura.rotulo.toLowerCase()}, score ${lead.score}`}
      className={cn(
        "cursor-grab rounded-md border border-border border-l-[3px] bg-card p-3 shadow-card outline-none transition-[box-shadow,border-color,transform] duration-150 ease-out",
        "hover:border-border-forte hover:shadow-suave focus-visible:ring-2 focus-visible:ring-ring/60 active:cursor-grabbing",
        temperatura.borda,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium leading-tight">{nome}</p>
          {lead.produto_interesse && (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {lead.produto_interesse}
            </p>
          )}
        </div>
        <ScoreAnel valor={lead.score} temperatura={temperatura.tom} tamanho={34} traco={3} />
      </div>

      {(resumo || sentimento) && (
        <div className="mt-2 flex items-start gap-1.5">
          {sentimento && (
            <sentimento.icone
              className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", sentimento.cor)}
              aria-label={SENTIMENTOS[lead.sentimento ?? ""] ?? ""}
            />
          )}
          {resumo && (
            <p className="line-clamp-2 text-xs leading-snug text-foreground/80">{resumo}</p>
          )}
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {lead.atendimento_humano && (
            <Pill tom="humano" tamanho="sm" title="Precisa de humano">
              <Hand className="h-3 w-3" aria-hidden />
              Humano
            </Pill>
          )}
          {lead.nao_contatar && (
            <Pill tom="erro" tamanho="sm" title="Pediu para não ser contatado">
              <Ban className="h-3 w-3" aria-hidden />
              Não contatar
            </Pill>
          )}
        </div>
        {lead.ultima_mensagem_em && (
          <span className="num font-mono text-[11px] text-muted-foreground" title="Última mensagem">
            {relativo(lead.ultima_mensagem_em)}
          </span>
        )}
      </div>
    </article>
  );
}
