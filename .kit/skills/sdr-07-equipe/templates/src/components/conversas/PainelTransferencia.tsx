// SDR Kit · faixa de transferência dentro da conversa (renderizada pelo PainelConversa):
// quem está com o lead, desde quando, por qual gatilho, o briefing completo e as ações
// (Assumir, Devolver para a Lia, Encerrar, Reatribuir). Sem transferência: só um botão discreto
// "Transferir para um vendedor". Ações passam pela função `transferencia-acao`; a transferência
// chega por realtime em `transferencias` filtrada por lead_id.
import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRightLeft, Bot, ChevronDown, Hand, Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Pill } from "@/components/ui-kit";
import {
  useEstadoEquipe,
  useGatilhos,
  useRealtime,
  useVendedores,
} from "@/components/equipe/useEquipe";
import { mensagemDeErro } from "@/lib/banco";
import { chamarTransferencia, lerTransferenciaDoLead, registrarUrlApp } from "@/lib/equipe";
import { db, formatarHora } from "@/lib/plataforma";
import type { AcaoTransferencia, CorpoTransferencia, Transferencia } from "@/types/equipe";
import { ROTULO_STATUS_TRANSFERENCIA } from "@/types/equipe";
import type { Lead } from "@/types/sdr";

const QUALQUER_VENDEDOR = "__qualquer__";

type Carga =
  | { estado: "carregando" }
  | { estado: "ausente" }
  | { estado: "pronto"; transferencia: Transferencia | null };

// ---------------------------------------------------------------------------
// Sem transferência: botão discreto + popover
// ---------------------------------------------------------------------------

function BotaoTransferir({
  leadId,
  vendedores,
  ocupado,
  aoTransferir,
}: {
  leadId: string;
  vendedores: Array<{ id: string; nome: string }>;
  ocupado: boolean;
  aoTransferir: (corpo: CorpoTransferencia) => Promise<boolean>;
}) {
  const [aberto, setAberto] = useState(false);
  const [vendedorId, setVendedorId] = useState(QUALQUER_VENDEDOR);
  const [motivo, setMotivo] = useState("");

  const transferir = async () => {
    const texto = motivo.trim();
    if (!texto) {
      toast.error("Diga o motivo: ele vai no briefing para o vendedor.");
      return;
    }
    const ok = await aoTransferir({
      acao: "transferir",
      lead_id: leadId,
      ...(vendedorId !== QUALQUER_VENDEDOR ? { vendedor_id: vendedorId } : {}),
      motivo: texto,
    });
    if (ok) {
      setAberto(false);
      setMotivo("");
      setVendedorId(QUALQUER_VENDEDOR);
    }
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <ArrowRightLeft className="h-4 w-4" aria-hidden />
          <span className="ml-1">Transferir para um vendedor</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3">
        <div>
          <p className="font-medium">Transferir para um vendedor</p>
          <p className="text-xs text-muted-foreground">
            A Lia avisa o cliente, manda o briefing ao vendedor e para de responder.
          </p>
        </div>
        {vendedores.length === 0 ? (
          <p className="rounded-md border border-dashed border-border-forte p-3 text-xs text-muted-foreground">
            Nenhum vendedor ativo.{" "}
            <Link to="/equipe" className="text-primary underline-offset-4 hover:underline">
              Cadastre em Equipe
            </Link>{" "}
            ou transfira sem vendedor definido.
          </p>
        ) : null}
        <Select value={vendedorId} onValueChange={setVendedorId}>
          <SelectTrigger aria-label="Vendedor">
            <SelectValue placeholder="Escolha o vendedor" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={QUALQUER_VENDEDOR}>Qualquer vendedor disponível</SelectItem>
            {vendedores.map((v) => (
              <SelectItem key={v.id} value={v.id}>
                {v.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Textarea
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          rows={3}
          placeholder="Por que transferir? Ex.: quer negociar à vista acima de R$ 2 mil."
          aria-label="Motivo da transferência"
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setAberto(false)}>
            Cancelar
          </Button>
          <Button size="sm" disabled={ocupado || !motivo.trim()} onClick={() => void transferir()}>
            {ocupado ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <ArrowRightLeft className="h-4 w-4" aria-hidden />
            )}
            <span className="ml-1">Transferir</span>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Caso legado: atendimento_humano sem transferência registrada
// ---------------------------------------------------------------------------

function FaixaAtendimentoManual({ lead }: { lead: Lead }) {
  const [devolvendo, setDevolvendo] = useState(false);

  const devolver = async () => {
    setDevolvendo(true);
    const { error } = await db
      .from("leads")
      .update({ atendimento_humano: false })
      .eq("id", lead.id);
    if (error) {
      toast.error(`Não foi possível devolver a conversa: ${mensagemDeErro(error)}`);
      setDevolvendo(false);
      return;
    }
    await db.from("lead_eventos").insert({
      lead_id: lead.id,
      tipo: "devolvido_ia",
      descricao: "Conversa devolvida para a Lia pela tela",
    });
    toast.success("A Lia voltou a atender esta conversa.");
    setDevolvendo(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-humano/15 px-4 py-2 text-sm">
      <UserRound className="h-4 w-4 shrink-0 text-humano" aria-hidden />
      <span className="min-w-0 flex-1">
        <strong>Atendimento manual.</strong> Uma pessoa assumiu; a Lia não responde até devolver.
      </span>
      <Button size="sm" variant="outline" disabled={devolvendo} onClick={() => void devolver()}>
        {devolvendo ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <Bot className="h-4 w-4" aria-hidden />
        )}
        <span className="ml-1">Devolver para a Lia</span>
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Com transferência: faixa, briefing e ações
// ---------------------------------------------------------------------------

function FaixaTransferencia({
  transferencia,
  vendedorNome,
  gatilhoNome,
  vendedores,
  ocupado,
  agir,
}: {
  transferencia: Transferencia;
  vendedorNome: string | null;
  gatilhoNome: string | null;
  vendedores: Array<{ id: string; nome: string }>;
  ocupado: AcaoTransferencia | null;
  agir: (corpo: CorpoTransferencia, sucesso: string) => Promise<boolean>;
}) {
  const t = transferencia;
  const desde = formatarHora(t.assumida_em ?? t.criado_em);
  const motivo = gatilhoNome ?? t.motivo ?? "transferência manual";

  return (
    <div className="space-y-2 border-b border-border bg-humano/15 px-4 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Hand className="h-4 w-4 shrink-0 text-humano" aria-hidden />
        <span className="min-w-0 flex-1">
          <strong>Com {vendedorNome ?? "um vendedor a definir"}</strong>
          {desde ? ` desde ${desde}` : ""} · motivo: {motivo}
        </span>
        <Pill tom="humano" tamanho="sm" ponto>
          {ROTULO_STATUS_TRANSFERENCIA[t.status]}
        </Pill>
      </div>

      {t.briefing && (
        <Collapsible>
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground [&[data-state=open]>svg]:rotate-180"
            >
              Briefing enviado ao vendedor
              <ChevronDown className="ml-1 h-3.5 w-3.5 transition-transform" aria-hidden />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre className="mt-1 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-background/50 p-3 font-sans text-sm leading-relaxed">
              {t.briefing}
            </pre>
          </CollapsibleContent>
        </Collapsible>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {t.status === "aberta" && (
          <Button
            size="sm"
            disabled={!!ocupado}
            onClick={() =>
              void agir(
                { acao: "assumir", transferencia_id: t.id },
                "Conversa assumida. A Lia não responde até você devolver.",
              )
            }
          >
            {ocupado === "assumir" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <UserRound className="h-4 w-4" aria-hidden />
            )}
            <span className="ml-1">Assumir</span>
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={!!ocupado}
          onClick={() =>
            void agir(
              { acao: "devolver", transferencia_id: t.id },
              "A Lia voltou a atender esta conversa.",
            )
          }
        >
          {ocupado === "devolver" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Bot className="h-4 w-4" aria-hidden />
          )}
          <span className="ml-1">Devolver para a Lia</span>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!!ocupado}
          onClick={() =>
            void agir(
              { acao: "encerrar", transferencia_id: t.id },
              "Transferência encerrada. A conversa fica registrada.",
            )
          }
        >
          {ocupado === "encerrar" && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}
          Encerrar
        </Button>
        {vendedores.length > 0 && (
          <Select
            {...(t.vendedor_id ? { value: t.vendedor_id } : {})}
            onValueChange={(id) => {
              const nome = vendedores.find((v) => v.id === id)?.nome ?? "outro vendedor";
              void agir(
                { acao: "reatribuir", transferencia_id: t.id, vendedor_id: id },
                `Conversa passada para ${nome}.`,
              );
            }}
            disabled={!!ocupado}
          >
            <SelectTrigger className="h-8 w-44 text-xs" aria-label="Reatribuir para">
              <SelectValue placeholder="Reatribuir…" />
            </SelectTrigger>
            <SelectContent>
              {vendedores.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------

export function PainelTransferencia({ lead }: { lead: Lead }) {
  const { data: estadoEquipe } = useEstadoEquipe();
  const publicado = estadoEquipe?.publicado ?? false;
  const vendedores = useVendedores();
  const gatilhos = useGatilhos();
  const [carga, setCarga] = useState<Carga>({ estado: "carregando" });
  const [ocupado, setOcupado] = useState<AcaoTransferencia | null>(null);

  useEffect(() => {
    void registrarUrlApp();
  }, []);

  const recarregar = useCallback(async () => {
    const r = await lerTransferenciaDoLead(lead.id);
    if (r.ok) {
      setCarga({ estado: "pronto", transferencia: r.transferencia });
    } else if (r.ausente) {
      setCarga({ estado: "ausente" });
    } else {
      setCarga({ estado: "pronto", transferencia: null });
      toast.error(`Transferência: ${r.erro}`);
    }
  }, [lead.id]);

  useEffect(() => {
    setCarga({ estado: "carregando" });
    void recarregar();
  }, [recarregar]);

  useRealtime("transferencias", publicado, () => void recarregar(), `lead_id=eq.${lead.id}`);

  const listaVendedores = vendedores.data?.ok ? vendedores.data.itens : [];
  const ativos = listaVendedores.filter((v) => v.ativo).map((v) => ({ id: v.id, nome: v.nome }));
  const listaGatilhos = gatilhos.data?.ok ? gatilhos.data.itens : [];

  const agir = async (corpo: CorpoTransferencia, sucesso: string): Promise<boolean> => {
    setOcupado(corpo.acao);
    const r = await chamarTransferencia(corpo);
    setOcupado(null);
    if (!r.ok) {
      toast.error(r.erro);
      return false;
    }
    toast.success(sucesso);
    await recarregar();
    return true;
  };

  if (carga.estado === "carregando") return null;

  if (carga.estado === "ausente") {
    return (
      <>
        {lead.atendimento_humano && <FaixaAtendimentoManual lead={lead} />}
        <div className="flex items-center gap-2 border-b border-border px-4 py-1.5 text-xs text-muted-foreground">
          <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden />
          Transferência para vendedor chega na etapa 7.
        </div>
      </>
    );
  }

  const t = carga.transferencia;
  if (t) {
    return (
      <FaixaTransferencia
        transferencia={t}
        vendedorNome={listaVendedores.find((v) => v.id === t.vendedor_id)?.nome ?? null}
        gatilhoNome={listaGatilhos.find((g) => g.id === t.gatilho_id)?.nome ?? null}
        vendedores={ativos}
        ocupado={ocupado}
        agir={agir}
      />
    );
  }

  if (lead.atendimento_humano) return <FaixaAtendimentoManual lead={lead} />;

  if (lead.nao_contatar) return null;

  return (
    <div className="flex justify-end border-b border-border px-2 py-1">
      <BotaoTransferir
        leadId={lead.id}
        vendedores={ativos}
        ocupado={ocupado === "transferir"}
        aoTransferir={(corpo) =>
          agir(corpo, "Transferido. A Lia avisa o cliente e manda o briefing ao vendedor.")
        }
      />
    </div>
  );
}

export default PainelTransferencia;
