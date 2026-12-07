// SDR Kit · seção Gatilhos de transferência: uma linha por gatilho com switch ativo e os
// parâmetros editáveis conforme o tipo (palavras, sentimentos, objeções, valor, falhas).
// Salvar é por linha; "Transferência manual" não tem switch nem parâmetros.
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Save, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { EmptyState, Pill, Superficie } from "@/components/ui-kit";
import { mensagemDeErro } from "@/lib/banco";
import { AVISO_ETAPA_7, type Leitura } from "@/lib/equipe";
import { numeroDeTexto } from "@/lib/normalizar";
import { db } from "@/lib/plataforma";
import { cn } from "@/lib/utils";
import {
  CAMPOS_POR_TIPO,
  DICA_PARAMETRO,
  OPCOES_OBJECAO,
  OPCOES_SENTIMENTO,
  ROTULO_TIPO_GATILHO,
  parametrosParaSalvar,
  type CampoParametro,
  type Gatilho,
  type ParametrosGatilho,
} from "@/types/equipe";
import {
  CHAVE_GATILHOS,
  useEstadoEquipe,
  useGatilhos,
  useInvalidarEquipe,
  useRealtime,
  useToastDeLeitura,
} from "./useEquipe";

const FALHAS_MINIMO = 1;

// ---------------------------------------------------------------------------
// Editores de parâmetro
// ---------------------------------------------------------------------------

function ChipsDePalavras({
  id,
  valor,
  aoMudar,
}: {
  id: string;
  valor: string[];
  aoMudar: (novo: string[]) => void;
}) {
  const [texto, setTexto] = useState("");

  const adicionar = () => {
    const novas = texto
      .split(/[,;\n]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .filter((t) => !valor.some((v) => v.toLowerCase() === t.toLowerCase()));
    if (novas.length > 0) aoMudar([...valor, ...novas]);
    setTexto("");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {valor.map((palavra) => (
          <span
            key={palavra}
            className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs ring-1 ring-inset ring-border"
          >
            {palavra}
            <button
              type="button"
              aria-label={`Remover ${palavra}`}
              className="rounded-full text-muted-foreground transition-colors hover:text-foreground"
              onClick={() => aoMudar(valor.filter((v) => v !== palavra))}
            >
              <X className="h-3 w-3" aria-hidden />
            </button>
          </span>
        ))}
        {valor.length === 0 && (
          <span className="text-xs text-muted-foreground">
            Nenhuma palavra ainda: assim o gatilho não dispara.
          </span>
        )}
      </div>
      <div className="flex gap-2">
        <Input
          id={id}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              adicionar();
            }
          }}
          placeholder="Digite e aperte Enter (ou vírgula)"
          className="h-9 max-w-sm"
          autoComplete="off"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9"
          disabled={!texto.trim()}
          onClick={adicionar}
        >
          <Plus className="h-4 w-4" aria-hidden />
          <span className="ml-1">Adicionar</span>
        </Button>
      </div>
    </div>
  );
}

function Multiselect({
  rotulo,
  opcoes,
  valor,
  aoMudar,
}: {
  rotulo: string;
  opcoes: ReadonlyArray<{ valor: string; rotulo: string }>;
  valor: string[];
  aoMudar: (novo: string[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={rotulo}>
      {opcoes.map((opcao) => {
        const marcado = valor.includes(opcao.valor);
        return (
          <button
            key={opcao.valor}
            type="button"
            aria-pressed={marcado}
            onClick={() =>
              aoMudar(marcado ? valor.filter((v) => v !== opcao.valor) : [...valor, opcao.valor])
            }
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition-colors",
              marcado
                ? "bg-primary/15 text-primary ring-primary/30"
                : "bg-input text-muted-foreground ring-border hover:text-foreground",
            )}
          >
            {opcao.rotulo}
          </button>
        );
      })}
    </div>
  );
}

function CampoValor({
  id,
  valor,
  aoMudar,
}: {
  id: string;
  valor: number | null;
  aoMudar: (novo: number | null) => void;
}) {
  const [texto, setTexto] = useState(valor == null ? "" : String(valor));
  // Quando o banco muda por fora (salvou, realtime), o campo acompanha.
  useEffect(() => {
    if (numeroDeTexto(texto) !== valor) setTexto(valor == null ? "" : String(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-muted-foreground">R$</span>
      <Input
        id={id}
        inputMode="decimal"
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          aoMudar(numeroDeTexto(e.target.value));
        }}
        placeholder="1500"
        className="num h-9 w-36"
      />
    </div>
  );
}

function CampoFalhas({
  id,
  valor,
  aoMudar,
}: {
  id: string;
  valor: number | null;
  aoMudar: (novo: number | null) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input
        id={id}
        type="number"
        min={FALHAS_MINIMO}
        step={1}
        value={valor ?? ""}
        onChange={(e) => {
          const n = Number(e.target.value);
          aoMudar(e.target.value === "" || !Number.isFinite(n) ? null : Math.trunc(n));
        }}
        className="num h-9 w-24"
      />
      <span className="text-sm text-muted-foreground">falhas seguidas</span>
    </div>
  );
}

function EditorParametro({
  gatilhoId,
  campo,
  parametros,
  aoMudar,
}: {
  gatilhoId: string;
  campo: CampoParametro;
  parametros: ParametrosGatilho;
  aoMudar: (mudanca: Partial<ParametrosGatilho>) => void;
}) {
  const id = `gatilho-${gatilhoId}-${campo}`;
  if (campo === "palavras") {
    return (
      <ChipsDePalavras
        id={id}
        valor={parametros.palavras}
        aoMudar={(palavras) => aoMudar({ palavras })}
      />
    );
  }
  if (campo === "sentimentos") {
    return (
      <Multiselect
        rotulo="Sentimentos"
        opcoes={OPCOES_SENTIMENTO}
        valor={parametros.sentimentos}
        aoMudar={(sentimentos) => aoMudar({ sentimentos })}
      />
    );
  }
  if (campo === "objecoes") {
    return (
      <Multiselect
        rotulo="Objeções"
        opcoes={OPCOES_OBJECAO}
        valor={parametros.objecoes}
        aoMudar={(objecoes) => aoMudar({ objecoes })}
      />
    );
  }
  if (campo === "valor_minimo") {
    return (
      <CampoValor
        id={id}
        valor={parametros.valor_minimo}
        aoMudar={(valor_minimo) => aoMudar({ valor_minimo })}
      />
    );
  }
  return (
    <CampoFalhas id={id} valor={parametros.falhas} aoMudar={(falhas) => aoMudar({ falhas })} />
  );
}

// ---------------------------------------------------------------------------
// Linha do gatilho
// ---------------------------------------------------------------------------

function validarParametros(campos: CampoParametro[], p: ParametrosGatilho): string | null {
  if (campos.includes("palavras") && p.palavras.length === 0) {
    return "Adicione pelo menos uma palavra. Sem palavras o gatilho nunca dispara.";
  }
  if (campos.includes("sentimentos") && p.sentimentos.length === 0) {
    return "Marque pelo menos um sentimento.";
  }
  if (campos.includes("objecoes") && p.objecoes.length === 0) {
    return "Marque pelo menos uma objeção.";
  }
  if (campos.includes("valor_minimo") && (p.valor_minimo == null || p.valor_minimo <= 0)) {
    return "Informe o valor a partir do qual a Lia chama uma pessoa.";
  }
  if (campos.includes("falhas") && (p.falhas == null || p.falhas < FALHAS_MINIMO)) {
    return `O número de falhas precisa ser ${FALHAS_MINIMO} ou mais.`;
  }
  return null;
}

function LinhaGatilho({ gatilho }: { gatilho: Gatilho }) {
  const qc = useQueryClient();
  const invalidar = useInvalidarEquipe();
  const campos = CAMPOS_POR_TIPO[gatilho.tipo];
  const nome = gatilho.nome || ROTULO_TIPO_GATILHO[gatilho.tipo];
  const manual = gatilho.tipo === "manual";

  const [parametros, setParametros] = useState<ParametrosGatilho>(gatilho.parametros);
  const [editado, setEditado] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // Quando o banco muda (realtime, outra aba), o rascunho acompanha, a não ser que haja edição pendente.
  useEffect(() => {
    if (!editado) setParametros(gatilho.parametros);
  }, [gatilho.parametros, editado]);

  const alterado =
    JSON.stringify(parametrosParaSalvar(gatilho.tipo, parametros)) !==
    JSON.stringify(parametrosParaSalvar(gatilho.tipo, gatilho.parametros));

  const mudar = (mudanca: Partial<ParametrosGatilho>) => {
    setEditado(true);
    setParametros((atual) => ({ ...atual, ...mudanca }));
  };

  async function alternarAtivo(ativo: boolean) {
    const anterior = qc.getQueryData<Leitura<Gatilho>>(CHAVE_GATILHOS);
    qc.setQueryData<Leitura<Gatilho>>(CHAVE_GATILHOS, (atual) =>
      atual && atual.ok
        ? { ...atual, itens: atual.itens.map((g) => (g.id === gatilho.id ? { ...g, ativo } : g)) }
        : atual,
    );
    const { error } = await db
      .from("gatilhos_transferencia")
      .update({ ativo })
      .eq("id", gatilho.id);
    if (error) {
      qc.setQueryData(CHAVE_GATILHOS, anterior);
      toast.error(
        `Não foi possível ${ativo ? "ligar" : "desligar"} o gatilho: ${mensagemDeErro(error)}`,
      );
      return;
    }
    toast.success(ativo ? `"${nome}" ligado.` : `"${nome}" desligado.`);
    void invalidar.gatilhos();
  }

  async function salvar() {
    const problema = validarParametros(campos, parametros);
    if (problema) {
      toast.error(problema);
      return;
    }
    setSalvando(true);
    const { error } = await db
      .from("gatilhos_transferencia")
      .update({ parametros: parametrosParaSalvar(gatilho.tipo, parametros) })
      .eq("id", gatilho.id);
    setSalvando(false);
    if (error) {
      toast.error(`Não foi possível salvar "${nome}": ${mensagemDeErro(error)}`);
      return;
    }
    toast.success(`"${nome}" salvo.`);
    await invalidar.gatilhos();
    setEditado(false);
  }

  return (
    <li className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0 space-y-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{nome}</p>
            <Pill tom={manual ? "primario" : gatilho.ativo ? "humano" : "neutro"} tamanho="sm">
              {manual ? "sempre disponível" : gatilho.ativo ? "ligado" : "desligado"}
            </Pill>
          </div>
          {gatilho.descricao && (
            <p className="text-sm text-muted-foreground">{gatilho.descricao}</p>
          )}
        </div>

        {manual ? (
          <p className="text-xs text-muted-foreground">
            Você transfere pela tela Conversas, com o botão “Transferir para um vendedor”.
          </p>
        ) : (
          campos.map((campo) => (
            <div key={campo} className="space-y-1.5">
              <label
                className="text-xs text-muted-foreground"
                htmlFor={`gatilho-${gatilho.id}-${campo}`}
              >
                {DICA_PARAMETRO[campo]}
              </label>
              <EditorParametro
                gatilhoId={gatilho.id}
                campo={campo}
                parametros={parametros}
                aoMudar={mudar}
              />
            </div>
          ))
        )}

        {!manual && campos.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={!alterado || salvando} onClick={() => void salvar()}>
              <Save className="h-4 w-4" aria-hidden />
              <span className="ml-1">{salvando ? "Salvando…" : "Salvar"}</span>
            </Button>
            {alterado && !salvando && (
              <span className="text-xs text-muted-foreground">Alterações ainda não salvas</span>
            )}
          </div>
        )}
      </div>

      {!manual && (
        <div className="flex items-start md:pt-0.5">
          <Switch
            checked={gatilho.ativo}
            onCheckedChange={(v) => void alternarAtivo(v)}
            aria-label={`${gatilho.ativo ? "Desligar" : "Ligar"} o gatilho ${nome}`}
          />
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Seção
// ---------------------------------------------------------------------------

export function Gatilhos() {
  const { data: estado } = useEstadoEquipe();
  const publicado = estado?.publicado ?? false;
  const gatilhos = useGatilhos();
  const invalidar = useInvalidarEquipe();
  useRealtime("gatilhos_transferencia", publicado, () => void invalidar.gatilhos());
  useToastDeLeitura(gatilhos.data, "Gatilhos");

  const lista = gatilhos.data?.ok ? gatilhos.data.itens : [];
  const ausente = gatilhos.data ? !gatilhos.data.ok && gatilhos.data.ausente : false;

  return (
    <section aria-labelledby="equipe-gatilhos" className="space-y-4">
      <div className="flex items-center gap-2">
        <Zap className="h-5 w-5 text-humano" aria-hidden />
        <div>
          <h2 id="equipe-gatilhos" className="titulo-secao">
            Gatilhos de transferência
          </h2>
          <p className="text-sm text-muted-foreground">
            Quando a Lia para de responder e chama um vendedor. Ligue, desligue e ajuste cada um.
          </p>
        </div>
      </div>

      {gatilhos.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : ausente ? (
        <EmptyState
          compacto
          titulo="Gatilhos chegam na etapa 7"
          descricao={`${AVISO_ETAPA_7} Os gatilhos padrão são criados junto com o backend.`}
        />
      ) : lista.length === 0 ? (
        <EmptyState
          compacto
          titulo="Nenhum gatilho cadastrado"
          descricao="Os gatilhos padrão são criados pela migration da etapa 7. Sem gatilho, só a transferência manual funciona."
        />
      ) : (
        <Superficie semPadding>
          <ul className="divide-y divide-border">
            {lista.map((g) => (
              <LinhaGatilho key={g.id} gatilho={g} />
            ))}
          </ul>
        </Superficie>
      )}
    </section>
  );
}

export default Gatilhos;
