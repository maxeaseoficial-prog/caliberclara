// SDR Kit · aba Sequências: liga/desliga cada sequência e edita os passos (ordem, atraso, objetivo)
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/ui-kit/EmptyState";
import { Pill } from "@/components/ui-kit/Pill";
import { Superficie } from "@/components/ui-kit/Superficie";
import { banco, mensagemDeErro } from "@/lib/banco";
import { GATILHOS, type PassoRascunho, type SequenciaComPassos } from "@/types/regua";
import { CHAVE_SEQUENCIAS, lerSequencias } from "./consultas";

const ATRASO_PADRAO_HORAS = 24;

function mesmosPassos(a: PassoRascunho[], b: PassoRascunho[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((p, i) => {
    const q = b[i];
    return (
      !!q && p.ordem === q.ordem && p.atraso_horas === q.atraso_horas && p.objetivo === q.objetivo
    );
  });
}

function EditorDePassos({ sequencia }: { sequencia: SequenciaComPassos }) {
  const qc = useQueryClient();
  const original = useMemo<PassoRascunho[]>(
    () =>
      sequencia.sequencia_passos.map((p) => ({
        id: p.id,
        ordem: p.ordem,
        atraso_horas: Number(p.atraso_horas),
        objetivo: p.objetivo,
      })),
    [sequencia.sequencia_passos],
  );
  const [passos, setPassos] = useState<PassoRascunho[]>(original);
  const [editado, setEditado] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // Quando o banco muda (outra aba, realtime), o rascunho acompanha, a não ser que haja edição pendente.
  useEffect(() => {
    if (!editado) setPassos(original);
  }, [original, editado]);

  const alterado = !mesmosPassos(passos, original);

  function mudar(indice: number, mudanca: Partial<PassoRascunho>) {
    setEditado(true);
    setPassos((lista) => lista.map((p, i) => (i === indice ? { ...p, ...mudanca } : p)));
  }

  function adicionar() {
    setEditado(true);
    const proximaOrdem = passos.reduce((m, p) => Math.max(m, p.ordem), 0) + 1;
    setPassos((lista) => [
      ...lista,
      { ordem: proximaOrdem, atraso_horas: ATRASO_PADRAO_HORAS, objetivo: "" },
    ]);
  }

  function remover(indice: number) {
    setEditado(true);
    setPassos((lista) => lista.filter((_, i) => i !== indice));
  }

  async function salvar() {
    if (passos.some((p) => !p.objetivo.trim())) {
      toast.error(
        "Todo passo precisa de um objetivo: é o que o agente usa para escrever a mensagem.",
      );
      return;
    }
    if (passos.some((p) => !Number.isFinite(p.atraso_horas) || p.atraso_horas < 0)) {
      toast.error("O atraso em horas precisa ser zero ou mais.");
      return;
    }
    // Renumera 1..n pela ordem informada: a ordem é única por sequência no banco.
    const ordenados = [...passos]
      .sort((a, b) => a.ordem - b.ordem)
      .map((p, i) => ({
        sequencia_id: sequencia.id,
        ordem: i + 1,
        atraso_horas: p.atraso_horas,
        objetivo: p.objetivo.trim(),
      }));
    setSalvando(true);
    const { error: erroGravar } =
      ordenados.length > 0
        ? await banco
            .from("sequencia_passos")
            .upsert(ordenados, { onConflict: "sequencia_id,ordem" })
        : { error: null };
    const { error: erroSobra } = await banco
      .from("sequencia_passos")
      .delete()
      .eq("sequencia_id", sequencia.id)
      .gt("ordem", ordenados.length);
    setSalvando(false);
    const erro = erroGravar ?? erroSobra;
    if (erro) {
      toast.error(`Não foi possível salvar os passos: ${mensagemDeErro(erro)}`);
      return;
    }
    toast.success("Passos salvos.");
    // Espera a lista recarregar antes de soltar o rascunho, para a tela não piscar com os valores antigos.
    await qc.invalidateQueries({ queryKey: CHAVE_SEQUENCIAS });
    setEditado(false);
  }

  return (
    <div className="space-y-3">
      {passos.length === 0 && (
        <p className="rounded-md border border-dashed border-border-forte bg-input/60 px-3 py-4 text-sm text-muted-foreground">
          Sem passos: esta sequência não manda nada. Adicione pelo menos um.
        </p>
      )}
      <ol className="space-y-3">
        {passos.map((p, i) => (
          <li
            key={p.id ?? `novo-${i}`}
            className="grid gap-2 rounded-md border border-border bg-input/40 p-3 sm:grid-cols-[4.5rem_8rem_1fr_auto] sm:items-start"
          >
            <div>
              <label className="eyebrow" htmlFor={`ordem-${sequencia.id}-${i}`}>
                Ordem
              </label>
              <Input
                id={`ordem-${sequencia.id}-${i}`}
                type="number"
                min={1}
                value={p.ordem}
                onChange={(e) => mudar(i, { ordem: Number(e.target.value) || 1 })}
                className="mt-1 h-9 font-mono"
              />
            </div>
            <div>
              <label className="eyebrow" htmlFor={`atraso-${sequencia.id}-${i}`}>
                Depois de (h)
              </label>
              <Input
                id={`atraso-${sequencia.id}-${i}`}
                type="number"
                min={0}
                step={0.5}
                value={p.atraso_horas}
                onChange={(e) => mudar(i, { atraso_horas: Number(e.target.value) })}
                className="mt-1 h-9 font-mono"
              />
            </div>
            <div>
              <label className="eyebrow" htmlFor={`objetivo-${sequencia.id}-${i}`}>
                Objetivo da mensagem
              </label>
              <Textarea
                id={`objetivo-${sequencia.id}-${i}`}
                value={p.objetivo}
                onChange={(e) => mudar(i, { objetivo: e.target.value })}
                rows={2}
                placeholder="O que o agente deve conseguir com esta mensagem. Ele escreve o texto na hora, com o contexto da conversa."
                className="mt-1 min-h-[2.5rem]"
              />
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="mt-6"
              aria-label={`Remover passo ${p.ordem}`}
              onClick={() => remover(i)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={adicionar}>
          <Plus aria-hidden />
          Adicionar passo
        </Button>
        <Button size="sm" onClick={salvar} disabled={!alterado || salvando}>
          <Save aria-hidden />
          {salvando ? "Salvando…" : "Salvar passos"}
        </Button>
        {alterado && !salvando && (
          <Pill tom="morno" tamanho="sm" ponto>
            Alterações ainda não salvas
          </Pill>
        )}
      </div>
    </div>
  );
}

export function AbaSequencias() {
  const qc = useQueryClient();
  const {
    data: sequencias,
    isLoading,
    isError,
    error,
  } = useQuery({ queryKey: CHAVE_SEQUENCIAS, queryFn: lerSequencias });

  async function alternarAtiva(sequencia: SequenciaComPassos, ativa: boolean) {
    const anterior = qc.getQueryData<SequenciaComPassos[]>(CHAVE_SEQUENCIAS);
    qc.setQueryData<SequenciaComPassos[]>(CHAVE_SEQUENCIAS, (lista) =>
      (lista ?? []).map((s) => (s.id === sequencia.id ? { ...s, ativa } : s)),
    );
    const { error: erro } = await banco.from("sequencias").update({ ativa }).eq("id", sequencia.id);
    if (erro) {
      qc.setQueryData(CHAVE_SEQUENCIAS, anterior);
      toast.error(`Não foi possível salvar: ${mensagemDeErro(erro)}`);
      return;
    }
    toast.success(
      ativa
        ? `“${sequencia.nome}” ligada.`
        : `“${sequencia.nome}” desligada. Quem já está nela não recebe mais nada.`,
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-40 w-full" />
        ))}
      </div>
    );
  }
  if (isError)
    return (
      <p className="text-sm text-erro">
        Não foi possível carregar as sequências. {mensagemDeErro(error)}
      </p>
    );

  const lista = sequencias ?? [];
  if (lista.length === 0) {
    return (
      <EmptyState
        titulo="Nenhuma sequência"
        descricao="As sequências padrão chegam com a instalação da régua. Se não estão aqui, refaça a etapa Régua."
      />
    );
  }

  return (
    <div className="space-y-4">
      {lista.map((s) => {
        const gatilho = GATILHOS[s.gatilho];
        return (
          <Superficie
            key={s.id}
            variante={s.ativa ? "padrao" : "padrao"}
            className={s.ativa ? "" : "opacity-80"}
            aria-labelledby={`seq-${s.id}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id={`seq-${s.id}`} className="titulo-secao">
                    {s.nome}
                  </h2>
                  <Pill tom={s.ativa ? "regua" : "neutro"} ponto>
                    {s.ativa ? "Ligada" : "Desligada"}
                  </Pill>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {gatilho?.rotulo ?? s.gatilho}
                  </span>
                  {gatilho ? ` · ${gatilho.descricao}` : ""} · no máximo{" "}
                  <span className="num font-mono">{s.max_mensagens_por_dia}</span> por dia
                  {s.respeitar_horario ? ", só no horário da loja" : ""}
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Switch
                  checked={s.ativa}
                  onCheckedChange={(v) => alternarAtiva(s, v)}
                  aria-label={`${s.nome} ${s.ativa ? "ligada" : "desligada"}`}
                />
                <span className="text-muted-foreground">{s.ativa ? "Ligada" : "Desligada"}</span>
              </label>
            </div>
            <div className="mt-5">
              <EditorDePassos sequencia={s} />
            </div>
          </Superficie>
        );
      })}
    </div>
  );
}
