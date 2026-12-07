// SDR Kit · aba Simulador: conversa com a Lia sem celular. Cada envio chama a
// função `agente-sdr` com { simulador: true } e mostra, ao lado, em mono, as ferramentas
// que ela consultou antes de responder e quantas rodadas levou.
import { useCallback, useEffect, useRef, useState } from "react";
import { FlaskConical, Loader2, Plus, Send, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Pill } from "@/components/ui-kit/Pill";
import { Balao } from "@/components/conversas/Balao";
import { db, formatarTelefone, lerErroFuncao, nomeDoLead } from "@/lib/plataforma";
import type { Lead, Mensagem, RespostaAgente } from "@/types/sdr";
import { ROTULO_MOTIVO_AGENTE } from "@/types/sdr";

const PREFIXO_TELEFONE_TESTE = "5500000000";
const LIMITE_MENSAGENS = 200;
const PROFUNDIDADE_MAXIMA = 3;
const ITENS_MAXIMOS = 10;

/** Mostra um valor (argumentos ou resultado de ferramenta) de forma legível, sem JSON cru. */
function ValorLegivel({ valor, nivel = 0 }: { valor: unknown; nivel?: number }) {
  if (valor === null || valor === undefined || valor === "") {
    return <span className="text-muted-foreground">vazio</span>;
  }
  if (typeof valor !== "object") {
    return (
      <span className="break-words text-foreground/90">
        {typeof valor === "boolean" ? (valor ? "sim" : "não") : String(valor)}
      </span>
    );
  }
  if (nivel >= PROFUNDIDADE_MAXIMA) {
    return <span className="break-all text-muted-foreground">{JSON.stringify(valor)}</span>;
  }
  if (Array.isArray(valor)) {
    if (valor.length === 0) return <span className="text-muted-foreground">nenhum item</span>;
    return (
      <ol className="list-decimal space-y-1 pl-4 marker:text-muted-foreground">
        {valor.slice(0, ITENS_MAXIMOS).map((v, i) => (
          <li key={i}>
            <ValorLegivel valor={v} nivel={nivel + 1} />
          </li>
        ))}
        {valor.length > ITENS_MAXIMOS && (
          <li className="list-none text-muted-foreground">
            … e mais {valor.length - ITENS_MAXIMOS}
          </li>
        )}
      </ol>
    );
  }
  const entradas = Object.entries(valor as Record<string, unknown>);
  if (entradas.length === 0) return <span className="text-muted-foreground">vazio</span>;
  return (
    <dl className="space-y-0.5">
      {entradas.map(([k, v]) => (
        <div key={k} className="flex gap-2">
          <dt className="shrink-0 text-frio">{k}:</dt>
          <dd className="min-w-0 flex-1">
            <ValorLegivel valor={v} nivel={nivel + 1} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PainelFerramentas({
  resposta,
  enviando,
}: {
  resposta: RespostaAgente | null;
  enviando: boolean;
}) {
  const ferramentas = resposta?.ferramentas ?? [];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="eyebrow">Bastidores</p>
          <h2 className="titulo-bloco mt-0.5 flex items-center gap-2">
            <Wrench className="h-4 w-4 text-muted-foreground" aria-hidden /> Ferramentas
          </h2>
        </div>
        {typeof resposta?.rodadas === "number" && (
          <Pill tom="neutro" title="Quantas vezes a Lia pensou e consultou antes de responder">
            <span className="num font-mono">{resposta.rodadas}</span> rodada
            {resposta.rodadas === 1 ? "" : "s"}
          </Pill>
        )}
      </div>

      {enviando ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> A Lia está pensando…
        </p>
      ) : !resposta ? (
        <p className="text-sm text-muted-foreground">
          Mande uma mensagem para ver o que a Lia consulta antes de responder: catálogo, estoque,
          condições, ficha do cliente.
        </p>
      ) : ferramentas.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma ferramenta chamada nesta resposta. A Lia respondeu direto.
        </p>
      ) : (
        <ol className="space-y-3">
          {ferramentas.map((f, i) => (
            <li
              key={`${f.nome}-${i}`}
              className="rounded-md border border-border bg-input/60 p-3 font-mono text-xs shadow-realce"
            >
              <p className="mb-2 flex items-center gap-2 text-[13px] font-medium text-primary">
                <span className="num text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                {f.nome || "ferramenta"}
                <span className="text-muted-foreground">()</span>
                {f.ok === false && (
                  <Pill tom="erro" tamanho="sm" className="font-sans">
                    falhou
                  </Pill>
                )}
              </p>
              <div className="space-y-2">
                <div>
                  <p className="eyebrow mb-1 font-sans">Pedido</p>
                  <ValorLegivel valor={f.args ?? {}} />
                </div>
                <div>
                  <p className="eyebrow mb-1 font-sans">Resposta</p>
                  <ValorLegivel valor={f.resultado} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function Simulador() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadId, setLeadId] = useState<string | null>(null);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [criando, setCriando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [rascunho, setRascunho] = useState("");
  const [ultimaResposta, setUltimaResposta] = useState<RespostaAgente | null>(null);
  const locais = useRef<Mensagem[]>([]);
  const fimRef = useRef<HTMLDivElement>(null);

  const leadAtual = leads.find((l) => l.id === leadId) ?? null;

  useEffect(() => {
    void (async () => {
      const { data, error } = await db
        .from("leads")
        .select("*")
        .eq("origem", "simulador")
        .order("criado_em", { ascending: false });
      if (error) toast.error("Não foi possível carregar os leads de teste.");
      const lista = (data ?? []) as Lead[];
      setLeads(lista);
      const primeiro = lista[0];
      if (primeiro) setLeadId(primeiro.id);
      setCarregando(false);
    })();
  }, []);

  const carregarMensagens = useCallback(async (id: string): Promise<Mensagem[]> => {
    const { data, error } = await db
      .from("mensagens")
      .select("*")
      .eq("lead_id", id)
      .order("criado_em", { ascending: false })
      .limit(LIMITE_MENSAGENS);
    if (error) return [];
    return ((data ?? []) as Mensagem[]).slice().reverse();
  }, []);

  useEffect(() => {
    locais.current = [];
    setUltimaResposta(null);
    if (!leadId) {
      setMensagens([]);
      return undefined;
    }
    let ativo = true;
    void carregarMensagens(leadId).then((lista) => {
      if (ativo) setMensagens(lista);
    });
    return () => {
      ativo = false;
    };
  }, [leadId, carregarMensagens]);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: "end" });
  }, [mensagens.length, enviando]);

  const criarLeadTeste = async () => {
    setCriando(true);
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const sufixo = String(Math.floor(Math.random() * 1000)).padStart(3, "0");
      const { data, error } = await db
        .from("leads")
        .insert({
          nome: `Teste ${sufixo}`,
          telefone: `${PREFIXO_TELEFONE_TESTE}${sufixo}`,
          origem: "simulador",
        })
        .select("*")
        .single();
      if (!error && data) {
        const novo = data as Lead;
        setLeads((prev) => [novo, ...prev]);
        setLeadId(novo.id);
        toast.success(`Lead de teste criado: ${novo.nome}.`);
        setCriando(false);
        return;
      }
      if (error && !/duplicate|unique/i.test(error.message)) {
        toast.error(`Não foi possível criar o lead de teste: ${error.message}`);
        break;
      }
    }
    setCriando(false);
  };

  const mesclar = (gravadas: Mensagem[]): Mensagem[] =>
    [...gravadas, ...locais.current].sort(
      (a, b) => new Date(a.criado_em).getTime() - new Date(b.criado_em).getTime(),
    );

  const enviar = async () => {
    const texto = rascunho.trim();
    if (!texto || !leadId || enviando) return;
    setEnviando(true);
    setRascunho("");
    const inicio = new Date();
    const entradaLocal: Mensagem = {
      id: `local-${inicio.getTime()}`,
      lead_id: leadId,
      direcao: "entrada",
      conteudo: texto,
      tipo: "texto",
      midia_url: null,
      midia_mime: null,
      whatsapp_id: null,
      autor: "cliente",
      origem: "simulador",
      processada: true,
      criado_em: inicio.toISOString(),
    };
    setMensagens((prev) => [...prev, entradaLocal]);

    const { data, error } = await db.functions.invoke("agente-sdr", {
      body: { lead_id: leadId, simulador: true, texto },
    });
    const resposta = (data ?? null) as RespostaAgente | null;
    if (error || !resposta || resposta.ok === false) {
      toast.error(await lerErroFuncao(error, resposta));
      locais.current = [...locais.current, entradaLocal];
      setEnviando(false);
      return;
    }
    setUltimaResposta(resposta);
    if (resposta.respondeu === false) {
      // A atendente não respondeu de propósito (desligada, lead com humano…): aviso, não erro.
      const motivo = resposta.motivo ?? "";
      toast.warning(ROTULO_MOTIVO_AGENTE[motivo] ?? `A atendente não respondeu (${motivo}).`);
    }

    // A função grava em `mensagens`; o banco é a fonte. Se algo não foi gravado, completa localmente.
    const gravadas = await carregarMensagens(leadId);
    const depoisDoInicio = (m: Mensagem) =>
      new Date(m.criado_em).getTime() >= inicio.getTime() - 1000;
    const temEntrada = gravadas.some((m) => m.direcao === "entrada" && depoisDoInicio(m));
    const temSaida = gravadas.some((m) => m.direcao === "saida" && depoisDoInicio(m));
    const textoResposta = resposta.resposta ?? "";
    if (!temEntrada) locais.current = [...locais.current, entradaLocal];
    if (!temSaida && textoResposta) {
      locais.current = [
        ...locais.current,
        {
          ...entradaLocal,
          id: `local-resp-${Date.now()}`,
          direcao: "saida",
          autor: "agente",
          conteudo: textoResposta,
          criado_em: new Date().toISOString(),
        },
      ];
    }
    setMensagens(mesclar(gravadas));
    setEnviando(false);
  };

  if (carregando) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Preparando o simulador…
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_360px]">
      <section className="vidro flex min-h-0 flex-col overflow-hidden rounded-lg">
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-morno/15 text-morno">
            <FlaskConical className="h-4 w-4" aria-hidden />
          </span>
          <Select value={leadId ?? ""} onValueChange={(v) => setLeadId(v)}>
            <SelectTrigger className="h-9 w-64" aria-label="Lead de teste">
              <SelectValue placeholder="Escolha um lead de teste" />
            </SelectTrigger>
            <SelectContent>
              {leads.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {nomeDoLead(l)} · {formatarTelefone(l.telefone)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            disabled={criando}
            onClick={() => void criarLeadTeste()}
          >
            {criando ? <Loader2 className="animate-spin" /> : <Plus />}
            Novo lead de teste
          </Button>
          <p className="basis-full text-xs text-muted-foreground">
            Nada sai pelo WhatsApp. O que você escreve aqui é tratado como se fosse o cliente.
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-background/40 px-4 py-4">
          {!leadAtual ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Crie um lead de teste para começar. Ele fica separado dos clientes de verdade.
            </p>
          ) : mensagens.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Escreva como se fosse o cliente. Exemplo: "oi, vocês têm fone bluetooth?"
            </p>
          ) : (
            <div className="space-y-3">
              {mensagens.map((m) => (
                <Balao key={m.id} mensagem={m} />
              ))}
              {enviando && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> A Lia está digitando…
                </p>
              )}
              <div ref={fimRef} />
            </div>
          )}
        </div>

        <form
          className="flex items-end gap-2 border-t border-border p-3"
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
            disabled={!leadAtual || enviando}
            placeholder={
              leadAtual
                ? "Escreva como o cliente. Enter envia."
                : "Escolha ou crie um lead de teste"
            }
            className="max-h-40 min-h-[40px] resize-none"
            aria-label="Mensagem do cliente simulado"
          />
          <Button
            type="submit"
            size="icon"
            disabled={!leadAtual || enviando || !rascunho.trim()}
            aria-label="Enviar"
          >
            {enviando ? <Loader2 className="animate-spin" /> : <Send />}
          </Button>
        </form>
      </section>

      <aside className="vidro min-h-0 overflow-y-auto rounded-lg p-4">
        <PainelFerramentas resposta={ultimaResposta} enviando={enviando} />
      </aside>
    </div>
  );
}

export default Simulador;
