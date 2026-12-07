// SDR Kit · coluna direita da tela Conversas: cabeçalho do lead (etapa, temperatura, anel de
// score), a faixa de quem atende (a Lia ou você), balões com separadores de dia e de histórico,
// e o campo de envio (função `whatsapp-envio`, autor humano).
//
// Etapa 7 (Equipe): a faixa "quem está atendendo" sai daqui e vira
// `<PainelTransferencia lead={lead} />`, renderizado logo abaixo do cabeçalho. As duas gravam o
// mesmo campo (`leads.atendimento_humano`), então não podem conviver.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BellOff, Bot, Loader2, Send, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Pill } from "@/components/ui-kit/Pill";
import { ScoreAnel } from "@/components/ui-kit/ScoreAnel";
import { Balao, Separador } from "@/components/conversas/Balao";
import { useMensagens } from "@/hooks/useMensagens";
import {
  chaveDoDia,
  db,
  formatarTelefone,
  iniciais,
  lerErroFuncao,
  nomeDoLead,
  rotuloDoDia,
} from "@/lib/plataforma";
import type { Lead, Mensagem, RespostaEnvio, Temperatura } from "@/types/sdr";
import { ROTULO_ETAPA, ROTULO_MOTIVO_ENVIO, ROTULO_TEMPERATURA } from "@/types/sdr";

interface PainelConversaProps {
  lead: Lead;
  /** Chamado depois de assumir/devolver, para a lista refletir sem esperar o realtime. */
  aoAtualizarLead: () => void;
  /** Só no celular: volta para a lista. */
  aoVoltar?: () => void;
}

type Item =
  | { chave: string; tipo: "separador"; texto: string; destaque?: boolean }
  | { chave: string; tipo: "mensagem"; mensagem: Mensagem };

function tomDaTemperatura(t: Temperatura | string | null | undefined): Temperatura {
  return t === "quente" || t === "morno" ? t : "frio";
}

/** Monta a linha do tempo: separador por dia e separador ao entrar/sair do histórico importado. */
function montarLinhaDoTempo(mensagens: Mensagem[]): Item[] {
  const itens: Item[] = [];
  let diaAnterior = "";
  let emHistorico = false;
  for (const m of mensagens) {
    const historico = m.origem === "historico";
    if (historico && !emHistorico) {
      itens.push({
        chave: `hist-ini-${m.id}`,
        tipo: "separador",
        texto: "Importado do histórico",
        destaque: true,
      });
    }
    if (!historico && emHistorico) {
      itens.push({
        chave: `hist-fim-${m.id}`,
        tipo: "separador",
        texto: "A partir daqui, conversa ao vivo",
        destaque: true,
      });
    }
    emHistorico = historico;
    const dia = chaveDoDia(m.criado_em);
    if (dia !== diaAnterior) {
      itens.push({
        chave: `dia-${dia}-${m.id}`,
        tipo: "separador",
        texto: rotuloDoDia(m.criado_em),
      });
      diaAnterior = dia;
    }
    itens.push({ chave: m.id, tipo: "mensagem", mensagem: m });
  }
  return itens;
}

export function PainelConversa({ lead, aoAtualizarLead, aoVoltar }: PainelConversaProps) {
  const { mensagens, carregando, recarregar } = useMensagens(lead.id);
  const [rascunho, setRascunho] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [alternando, setAlternando] = useState(false);
  const fimRef = useRef<HTMLDivElement>(null);

  const itens = useMemo(() => montarLinhaDoTempo(mensagens), [mensagens]);
  const nome = nomeDoLead(lead);
  const tom = tomDaTemperatura(lead.temperatura);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: "end" });
  }, [mensagens.length, lead.id]);

  const alternarAtendimento = async (humano: boolean) => {
    setAlternando(true);
    const { error } = await db
      .from("leads")
      .update({ atendimento_humano: humano })
      .eq("id", lead.id);
    if (error) {
      toast.error(
        `Não foi possível ${humano ? "assumir" : "devolver"} a conversa: ${error.message}`,
      );
      setAlternando(false);
      return;
    }
    await db.from("lead_eventos").insert({
      lead_id: lead.id,
      tipo: humano ? "assumido_humano" : "devolvido_ia",
      descricao: humano
        ? "Conversa assumida por um atendente pela tela"
        : "Conversa devolvida para a Lia pela tela",
    });
    toast.success(
      humano
        ? "Você assumiu a conversa. A Lia parou de responder."
        : "A Lia voltou a atender esta conversa.",
    );
    aoAtualizarLead();
    setAlternando(false);
  };

  const enviar = async () => {
    const texto = rascunho.trim();
    if (!texto || enviando || lead.nao_contatar) return;
    setEnviando(true);
    const { data, error } = await db.functions.invoke("whatsapp-envio", {
      body: { lead_id: lead.id, texto, autor: "humano" },
    });
    const resposta = (data ?? null) as RespostaEnvio | null;
    if (error) {
      toast.error(await lerErroFuncao(error, resposta));
      setEnviando(false);
      return;
    }
    if (!resposta?.enviado) {
      // Bloqueio esperado (modo de teste, não contatar) é aviso; o resto é erro.
      const motivo = resposta?.motivo;
      if (motivo) {
        toast.warning(ROTULO_MOTIVO_ENVIO[motivo] ?? `A mensagem não foi enviada (${motivo}).`);
      } else {
        toast.error(resposta?.erro || "Não foi possível enviar a mensagem.");
      }
      setEnviando(false);
      return;
    }
    setRascunho("");
    setEnviando(false);
    // a mensagem chega pelo realtime; se não chegar, recarrega uma vez
    window.setTimeout(() => void recarregar(), 1500);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Cabeçalho */}
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        {aoVoltar && (
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={aoVoltar}
            aria-label="Voltar para a lista"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
        )}
        <Avatar className="h-10 w-10">
          {lead.avatar_url && <AvatarImage src={lead.avatar_url} alt="" />}
          <AvatarFallback>{iniciais(nome)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-base font-semibold leading-tight">{nome}</p>
          <p className="num truncate font-mono text-[11px] text-muted-foreground">
            {formatarTelefone(lead.telefone)}
            {lead.cidade ? ` · ${lead.cidade}` : ""}
          </p>
        </div>
        <div className="hidden items-center justify-end gap-2 sm:flex">
          <Pill tom="neutro">{ROTULO_ETAPA[lead.etapa] ?? lead.etapa}</Pill>
          <Pill tom={tom} ponto>
            {ROTULO_TEMPERATURA[lead.temperatura] ?? lead.temperatura}
          </Pill>
          <ScoreAnel valor={lead.score ?? 0} temperatura={tom} tamanho={36} traco={3} />
        </div>
      </header>

      {/* Quem está atendendo (a etapa 7 troca este bloco por <PainelTransferencia lead={lead} />) */}
      {lead.nao_contatar ? (
        <div className="flex items-center gap-2 border-b border-erro/20 bg-erro/10 px-4 py-2 text-sm text-foreground">
          <BellOff className="h-4 w-4 shrink-0 text-erro" aria-hidden />
          <span>
            Este contato pediu para não receber mensagens. Nem a Lia nem você enviam nada por aqui.
          </span>
        </div>
      ) : lead.atendimento_humano ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-humano/20 bg-humano/12 px-4 py-2 text-sm">
          <UserRound className="h-4 w-4 shrink-0 text-humano" aria-hidden />
          <span className="flex-1">
            <strong className="font-medium">Você está atendendo.</strong>{" "}
            <span className="text-muted-foreground">A Lia não responde até você devolver.</span>
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={alternando}
            onClick={() => void alternarAtendimento(false)}
          >
            {alternando ? <Loader2 className="animate-spin" /> : <Bot />}
            Devolver para a IA
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 border-b border-primary/20 bg-primary/10 px-4 py-2 text-sm">
          <Bot className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="flex-1">
            <strong className="font-medium">A Lia está atendendo.</strong>{" "}
            <span className="text-muted-foreground">Assuma se quiser responder você mesmo.</span>
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={alternando}
            onClick={() => void alternarAtendimento(true)}
          >
            {alternando ? <Loader2 className="animate-spin" /> : <UserRound />}
            Assumir conversa
          </Button>
        </div>
      )}

      {/* Mensagens */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-background/40 px-4 py-4">
        {carregando && mensagens.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando mensagens…
          </div>
        ) : itens.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nenhuma mensagem ainda. Quando o cliente escrever, aparece aqui na hora.
          </p>
        ) : (
          <div className="space-y-3">
            {itens.map((item) =>
              item.tipo === "separador" ? (
                <Separador key={item.chave} texto={item.texto} destaque={item.destaque} />
              ) : (
                <Balao key={item.chave} mensagem={item.mensagem} />
              ),
            )}
            <div ref={fimRef} />
          </div>
        )}
      </div>

      {/* Envio */}
      <footer className="border-t border-border p-3">
        {lead.nao_contatar ? (
          <p className="px-1 py-2 text-center text-sm text-muted-foreground">
            Envio desligado: o contato pediu para não receber mensagens.
          </p>
        ) : (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void enviar();
            }}
          >
            <Textarea
              value={rascunho}
              onChange={(e) => setRascunho(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void enviar();
                }
              }}
              rows={1}
              placeholder={
                lead.atendimento_humano
                  ? "Escreva a resposta. Enter envia, Shift+Enter quebra linha."
                  : "Escreva como atendente (a Lia continua ativa até você assumir)."
              }
              className="max-h-40 min-h-[40px] resize-none"
              aria-label="Mensagem para o cliente"
            />
            <Button
              type="submit"
              size="icon"
              disabled={enviando || !rascunho.trim()}
              aria-label="Enviar"
            >
              {enviando ? <Loader2 className="animate-spin" /> : <Send />}
            </Button>
          </form>
        )}
      </footer>
    </div>
  );
}

export default PainelConversa;
