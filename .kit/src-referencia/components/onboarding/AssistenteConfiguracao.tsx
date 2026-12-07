// SDR Kit · assistente de configuração inicial em MODAL de cristal. Abre por cima do Painel
// (o app fica visível, desfocado e esmaecido atrás), com trilho dos 5 passos à esquerda, conteúdo
// à direita, barra de progresso fina no topo e Voltar/Pular/Continuar. "Fazer depois" fecha o
// modal e deixa uma faixa discreta no topo do app; só libera depois de salvar o passo 1.
// A lógica de passos vem de lib/onboarding.ts; os PassoX são os mesmos da tela antiga.
import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Clock, Loader2, SkipForward } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Marca } from "@/components/ui-kit/Marca";
import { Pill } from "@/components/ui-kit/Pill";
import { PassoCatalogo } from "@/components/onboarding/PassoCatalogo";
import { PassoInteligencia } from "@/components/onboarding/PassoInteligencia";
import { PassoLoja } from "@/components/onboarding/PassoLoja";
import { PassoPagamento } from "@/components/onboarding/PassoPagamento";
import { PassoWhatsApp } from "@/components/onboarding/PassoWhatsApp";
import { mensagemDeErro } from "@/lib/banco";
import {
  PASSOS_ONBOARDING,
  TOTAL_PASSOS_ONBOARDING,
  concluirOnboarding,
  limitarPasso,
  salvarPassoOnboarding,
  type EstadoOnboarding,
  type SalvarPasso,
} from "@/lib/onboarding";
import { cn } from "@/lib/utils";

const SEMPRE_OK: SalvarPasso = async () => true;

interface Props {
  aberto: boolean;
  estado: EstadoOnboarding | undefined;
  /** "Fazer depois": fecha o modal e mostra a faixa no topo do app. */
  aoAdiar: () => void;
  /** Depois de "Concluir": o AppLayout limpa a URL e avisa. */
  aoConcluir: () => void;
}

/** Só dá para fechar depois que o passo 1 (a loja) foi salvo, ou quando já está tudo concluído. */
function podeFechar(estado: EstadoOnboarding | undefined): boolean {
  if (!estado) return false;
  return estado.concluido || estado.passo >= 2;
}

export function AssistenteConfiguracao({ aberto, estado, aoAdiar, aoConcluir }: Props) {
  const liberado = podeFechar(estado);

  return (
    <Dialog
      open={aberto}
      onOpenChange={(o) => {
        if (!o && liberado) aoAdiar();
      }}
    >
      <DialogContent
        semFechar
        aria-describedby={undefined}
        onEscapeKeyDown={(e) => {
          if (!liberado) e.preventDefault();
        }}
        onPointerDownOutside={(e) => {
          if (!liberado) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (!liberado) e.preventDefault();
        }}
        className="w-[min(960px,calc(100vw-24px))] max-w-none gap-0 overflow-hidden p-0"
      >
        <Corpo estado={estado} liberado={liberado} aoAdiar={aoAdiar} aoConcluir={aoConcluir} />
      </DialogContent>
    </Dialog>
  );
}

interface CorpoProps {
  estado: EstadoOnboarding | undefined;
  liberado: boolean;
  aoAdiar: () => void;
  aoConcluir: () => void;
}

function Corpo({ estado, liberado, aoAdiar, aoConcluir }: CorpoProps) {
  const qc = useQueryClient();
  const [passo, setPasso] = useState(() => limitarPasso(estado?.passo ?? 1));
  const [ocupado, setOcupado] = useState(false);
  const salvarRef = useRef<SalvarPasso>(SEMPRE_OK);

  const registrarSalvar = useCallback((fn: SalvarPasso) => {
    salvarRef.current = fn;
  }, []);

  const atual = PASSOS_ONBOARDING.find((p) => p.numero === passo) ?? {
    numero: passo,
    titulo: "Configuração",
    descricao: "",
    opcional: false,
  };
  const ultimo = passo >= TOTAL_PASSOS_ONBOARDING;
  const progresso =
    ((passo - 1) / TOTAL_PASSOS_ONBOARDING) * 100 + 100 / TOTAL_PASSOS_ONBOARDING / 2;
  const passoSalvo = estado?.concluido ? TOTAL_PASSOS_ONBOARDING : (estado?.passo ?? 1);

  async function irPara(novo: number) {
    const alvo = limitarPasso(novo);
    try {
      await salvarPassoOnboarding(qc, alvo);
    } catch (e) {
      // Não prende a pessoa por causa disso: o passo segue na tela e o próximo avanço grava de novo.
      toast.error(`Não foi possível guardar o passo: ${mensagemDeErro(e)}`);
    }
    salvarRef.current = SEMPRE_OK;
    setPasso(alvo);
  }

  async function concluir() {
    await concluirOnboarding(qc);
    toast.success("Configuração inicial concluída. A Lia está pronta para vender.");
    aoConcluir();
  }

  async function continuar() {
    if (ocupado) return;
    setOcupado(true);
    try {
      const ok = await salvarRef.current();
      if (!ok) return;
      if (ultimo) await concluir();
      else await irPara(passo + 1);
    } catch (e) {
      toast.error(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function pular() {
    if (ocupado) return;
    setOcupado(true);
    try {
      if (ultimo) await concluir();
      else await irPara(passo + 1);
    } catch (e) {
      toast.error(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function voltar() {
    if (ocupado || passo <= 1) return;
    setOcupado(true);
    try {
      await irPara(passo - 1);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="relative">
      {/* Barra de progresso fina no topo */}
      <div className="absolute inset-x-0 top-0 z-10 h-[2px] bg-border" aria-hidden>
        <div
          className="h-full rounded-r-full bg-primary shadow-filete transition-[width] duration-200 ease-out"
          style={{ width: `${progresso}%` }}
        />
      </div>

      <div className="grid md:grid-cols-[280px_minmax(0,1fr)]">
        {/* Trilho dos passos */}
        <aside className="hidden flex-col border-r border-border-forte bg-input/40 p-6 md:flex">
          <div className="flex items-center gap-2.5">
            <Marca tamanho={28} />
            <div>
              <p className="font-display text-sm font-bold leading-none">SDR Kit</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Configuração inicial</p>
            </div>
          </div>
          <p className="mt-5 text-sm text-muted-foreground">
            Cinco passos e a atendente está pronta para vender. Dá para voltar aqui depois em
            Configurações.
          </p>

          <ol className="mt-6 space-y-1" aria-label="Passos">
            {PASSOS_ONBOARDING.map((p) => {
              const feito = p.numero < passoSalvo || (estado?.concluido ?? false);
              const corrente = p.numero === passo;
              return (
                <li
                  key={p.numero}
                  aria-current={corrente ? "step" : undefined}
                  className={cn(
                    "relative flex items-start gap-3 rounded-md px-3 py-2.5 transition-colors duration-150",
                    corrente && "bg-primary/10",
                  )}
                >
                  {corrente && (
                    <span
                      aria-hidden
                      className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-primary shadow-filete"
                    />
                  )}
                  <span
                    className={cn(
                      "num mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-display text-[11px] font-semibold ring-1 ring-inset",
                      corrente
                        ? "bg-primary text-primary-foreground ring-primary"
                        : feito
                          ? "bg-primary/15 text-primary ring-primary/30"
                          : "bg-input text-muted-foreground ring-border-forte",
                    )}
                  >
                    {feito && !corrente ? <Check className="h-3 w-3" aria-hidden /> : p.numero}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={cn(
                        "block text-sm font-medium leading-5",
                        corrente ? "text-foreground" : "text-foreground/80",
                      )}
                    >
                      {p.titulo}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {p.descricao}
                    </span>
                    <span className="mt-1 block">
                      {corrente ? (
                        <Pill tom="primario" tamanho="sm">
                          Agora
                        </Pill>
                      ) : feito ? (
                        <Pill tom="primario" tamanho="sm">
                          Feito
                        </Pill>
                      ) : p.opcional ? (
                        <Pill tom="neutro" tamanho="sm">
                          Opcional
                        </Pill>
                      ) : (
                        <Pill tom="neutro" tamanho="sm">
                          Pendente
                        </Pill>
                      )}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        </aside>

        {/* Conteúdo do passo */}
        <div className="flex min-h-0 flex-col">
          <header className="px-6 pb-4 pt-7">
            <div className="flex items-center gap-2 md:hidden" aria-hidden>
              <Marca tamanho={22} />
              <span className="font-display text-sm font-bold">Configuração inicial</span>
            </div>
            <p className="eyebrow mt-2 md:mt-0">
              Passo {passo} de {TOTAL_PASSOS_ONBOARDING}
              {atual.opcional ? " · opcional" : ""}
            </p>
            <DialogTitle className="titulo-pagina mt-1">{atual.titulo}</DialogTitle>
            {atual.descricao ? (
              <DialogDescription className="mt-1">{atual.descricao}</DialogDescription>
            ) : null}
            {/* Pontos dos passos no celular */}
            <ol className="mt-3 flex gap-1.5 md:hidden" aria-hidden>
              {PASSOS_ONBOARDING.map((p) => (
                <li
                  key={p.numero}
                  className={cn(
                    "h-1 flex-1 rounded-full",
                    p.numero <= passo ? "bg-primary" : "bg-border-forte",
                  )}
                />
              ))}
            </ol>
          </header>

          <div className="min-h-0 max-h-[min(62vh,600px)] overflow-y-auto px-6 pb-6">
            {passo === 1 && <PassoLoja registrarSalvar={registrarSalvar} />}
            {passo === 2 && <PassoCatalogo registrarSalvar={registrarSalvar} />}
            {passo === 3 && <PassoWhatsApp registrarSalvar={registrarSalvar} />}
            {passo === 4 && <PassoInteligencia registrarSalvar={registrarSalvar} />}
            {passo === 5 && <PassoPagamento registrarSalvar={registrarSalvar} />}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border-forte bg-input/40 px-6 py-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={aoAdiar}
              disabled={!liberado || ocupado}
              title={
                liberado ? "Fecha o assistente; você continua depois" : "Salve a loja primeiro"
              }
            >
              <Clock aria-hidden />
              Fazer depois
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                onClick={() => void voltar()}
                disabled={ocupado || passo <= 1}
              >
                <ArrowLeft aria-hidden />
                Voltar
              </Button>
              {atual.opcional && (
                <Button variant="outline" onClick={() => void pular()} disabled={ocupado}>
                  <SkipForward aria-hidden />
                  Pular
                </Button>
              )}
              <Button onClick={() => void continuar()} disabled={ocupado}>
                {ocupado ? (
                  <Loader2 className="animate-spin" aria-hidden />
                ) : ultimo ? (
                  <Check aria-hidden />
                ) : (
                  <ArrowRight aria-hidden />
                )}
                {ultimo ? "Concluir" : "Continuar"}
              </Button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}

export default AssistenteConfiguracao;
