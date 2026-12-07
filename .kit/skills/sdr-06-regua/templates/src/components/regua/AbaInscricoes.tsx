// SDR Kit · aba Inscrições: quem está na régua agora (enviar passo, cancelar) e o histórico recente
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Send, X } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Pill } from "@/components/ui-kit/Pill";
import { Superficie } from "@/components/ui-kit/Superficie";
import { banco, mensagemDeErro } from "@/lib/banco";
import { dataCompleta, dataHora, nomeDoLead, relativo, telefoneBonito } from "@/lib/formatar";
import { lerErroFuncao } from "@/lib/plataforma";
import { cn } from "@/lib/utils";
import {
  ROTULO_ACAO_REGUA,
  rotuloGatilho,
  rotuloMotivo,
  type InscricaoCompleta,
  type RespostaReguaTick,
} from "@/types/regua";
import {
  CHAVE_INSCRICOES_ATIVAS,
  CHAVE_INSCRICOES_HISTORICO,
  CHAVE_SEQUENCIAS,
  lerHistorico,
  lerInscricoesAtivas,
  lerSequencias,
} from "./consultas";

const ATUALIZAR_A_CADA_MS = 30_000;

function Cliente({ inscricao }: { inscricao: InscricaoCompleta }) {
  return (
    <Link
      to="/conversas"
      search={{ lead: inscricao.lead_id }}
      className="block rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
    >
      <p className="font-medium leading-tight">{nomeDoLead(inscricao.lead)}</p>
      <p className="num font-mono text-[11px] text-muted-foreground">
        {telefoneBonito(inscricao.lead?.telefone)}
      </p>
    </Link>
  );
}

function ProximoEnvio({ iso }: { iso: string | null }) {
  if (!iso) return <span className="text-sm text-muted-foreground">sem data</span>;
  const atrasado = new Date(iso).getTime() < Date.now();
  return (
    <span
      className={cn(
        "num flex items-center gap-1.5 font-mono text-xs",
        atrasado ? "text-morno" : "text-foreground/90",
      )}
      title={dataCompleta(iso)}
    >
      <Clock className="h-3.5 w-3.5" aria-hidden />
      {atrasado ? `atrasado (${relativo(iso)})` : relativo(iso)}
    </span>
  );
}

export function AbaInscricoes() {
  const qc = useQueryClient();
  const [enviando, setEnviando] = useState<string | null>(null);
  const [paraCancelar, setParaCancelar] = useState<InscricaoCompleta | null>(null);

  const ativas = useQuery({
    queryKey: CHAVE_INSCRICOES_ATIVAS,
    queryFn: lerInscricoesAtivas,
    refetchInterval: ATUALIZAR_A_CADA_MS,
  });
  const historico = useQuery({
    queryKey: CHAVE_INSCRICOES_HISTORICO,
    queryFn: lerHistorico,
    refetchInterval: ATUALIZAR_A_CADA_MS,
  });
  const sequencias = useQuery({ queryKey: CHAVE_SEQUENCIAS, queryFn: lerSequencias });

  useEffect(() => {
    const canal = banco
      .channel("regua-inscricoes")
      .on("postgres_changes", { event: "*", schema: "public", table: "inscricoes_regua" }, () => {
        void qc.invalidateQueries({ queryKey: ["inscricoes_regua"] });
      })
      .subscribe();
    return () => {
      void banco.removeChannel(canal);
    };
  }, [qc]);

  const totalDePassos = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const s of sequencias.data ?? []) mapa.set(s.id, s.sequencia_passos.length);
    return mapa;
  }, [sequencias.data]);

  const recarregar = () => void qc.invalidateQueries({ queryKey: ["inscricoes_regua"] });

  async function enviarAgora(inscricao: InscricaoCompleta) {
    setEnviando(inscricao.id);
    const { data, error } = await banco.functions.invoke("regua-tick", {
      body: { inscricao_id: inscricao.id, forcar: true },
    });
    setEnviando(null);
    const resposta = (data ?? null) as RespostaReguaTick | null;
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      toast.error(
        status === 401 || status === 403
          ? "O envio manual não está liberado para o usuário do app: a função regua-tick só aceita o token interno. A régua envia sozinha no próximo ciclo (a cada 15 min)."
          : `Não foi possível enviar: ${await lerErroFuncao(error, resposta)}`,
      );
      return;
    }
    const resultado = resposta?.resultado;
    const acao = resultado?.acao;
    const detalhe = resultado?.detalhe?.trim() || "";
    if (!acao) {
      toast.error(resposta?.erro || "A régua não disse o que fez. Tente de novo.");
      return;
    }
    const rotulo = ROTULO_ACAO_REGUA[acao] ?? acao;
    const cliente = nomeDoLead(inscricao.lead);
    if (acao === "enviado")
      toast.success(`${rotulo} para ${cliente}.${detalhe ? ` ${detalhe}` : ""}`);
    else if (acao === "erro") toast.error(`Não foi possível enviar: ${detalhe || "erro na régua"}`);
    else toast.message(`${rotulo}: ${cliente}.`, { description: detalhe || undefined });
    recarregar();
  }

  async function cancelar() {
    if (!paraCancelar) return;
    const { error } = await banco
      .from("inscricoes_regua")
      .update({ status: "cancelada", motivo_cancelamento: "manual" })
      .eq("id", paraCancelar.id);
    setParaCancelar(null);
    if (error) {
      toast.error(`Não foi possível cancelar: ${mensagemDeErro(error)}`);
      return;
    }
    toast.success("Inscrição cancelada. O lead não recebe mais mensagens desta sequência.");
    recarregar();
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="ativas" className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 id="ativas" className="titulo-secao">
            Na régua agora
          </h2>
          {ativas.data && ativas.data.length > 0 && (
            <Pill tom="regua" ponto>
              {ativas.data.length}
            </Pill>
          )}
        </div>
        {ativas.isLoading && <Skeleton className="h-24 w-full" />}
        {ativas.isError && (
          <p className="text-sm text-erro">
            Não foi possível carregar. {mensagemDeErro(ativas.error)}
          </p>
        )}
        {ativas.data && ativas.data.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Ninguém na régua. Leads entram sozinhos quando somem, reclamam do preço ou não pagam o
            link.
          </p>
        )}
        {ativas.data && ativas.data.length > 0 && (
          <Superficie semPadding className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Cliente</TableHead>
                  <TableHead>Sequência</TableHead>
                  <TableHead className="w-28">Enviadas</TableHead>
                  <TableHead className="w-44">Próximo envio</TableHead>
                  <TableHead className="w-64 text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ativas.data.map((i) => {
                  const total = totalDePassos.get(i.sequencia_id) ?? 0;
                  return (
                    <TableRow key={i.id}>
                      <TableCell>
                        <Cliente inscricao={i} />
                      </TableCell>
                      <TableCell>
                        <p className="text-sm">{i.sequencia?.nome ?? "—"}</p>
                        <p className="text-xs text-muted-foreground">
                          {rotuloGatilho(i.sequencia?.gatilho)}
                        </p>
                      </TableCell>
                      <TableCell className="num font-mono text-sm">
                        {i.passo_atual} de {total}
                      </TableCell>
                      <TableCell>
                        <ProximoEnvio iso={i.proximo_envio_em} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => enviarAgora(i)}
                            disabled={enviando === i.id || i.passo_atual >= total}
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden />
                            {enviando === i.id ? "Enviando…" : "Enviar passo agora"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="Cancelar inscrição"
                            onClick={() => setParaCancelar(i)}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Superficie>
        )}
      </section>

      <section aria-labelledby="historico" className="space-y-3">
        <h2 id="historico" className="titulo-secao">
          Últimas encerradas
        </h2>
        {historico.isLoading && <Skeleton className="h-24 w-full" />}
        {historico.data && historico.data.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhuma sequência encerrada ainda.</p>
        )}
        {historico.data && historico.data.length > 0 && (
          <Superficie semPadding className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Cliente</TableHead>
                  <TableHead>Sequência</TableHead>
                  <TableHead className="w-28">Enviadas</TableHead>
                  <TableHead>Como terminou</TableHead>
                  <TableHead className="w-32">Quando</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {historico.data.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>
                      <Cliente inscricao={i} />
                    </TableCell>
                    <TableCell className="text-sm">{i.sequencia?.nome ?? "—"}</TableCell>
                    <TableCell className="num font-mono text-sm">{i.passo_atual}</TableCell>
                    <TableCell>
                      <Pill tom={i.status === "concluida" ? "primario" : "neutro"}>
                        {rotuloMotivo(i.motivo_cancelamento, i.status)}
                      </Pill>
                    </TableCell>
                    <TableCell className="num font-mono text-xs text-muted-foreground">
                      {dataHora(i.atualizado_em)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Superficie>
        )}
      </section>

      <AlertDialog open={!!paraCancelar} onOpenChange={(o) => !o && setParaCancelar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Tirar {nomeDoLead(paraCancelar?.lead)} da régua?</AlertDialogTitle>
            <AlertDialogDescription>
              Ele não recebe mais as mensagens de “{paraCancelar?.sequencia?.nome}”. Se sumir de
              novo, pode entrar noutra sequência.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction onClick={cancelar}>Tirar da régua</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
