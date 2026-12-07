// SDR Kit · aba Condições de pagamento e frete: tabela editável, adicionar, excluir e importação por CSV
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Upload } from "lucide-react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui-kit/EmptyState";
import { Superficie } from "@/components/ui-kit/Superficie";
import { banco, lerTudo, mensagemDeErro } from "@/lib/banco";
import { moeda } from "@/lib/formatar";
import type { CondicaoPagamento, TipoCondicao } from "@/types/catalogo";
import { CAMPOS_CONDICAO } from "./camposImportacao";
import { CelulaEditavel } from "./CelulaEditavel";
import { ImportarCsv } from "./ImportarCsv";

const CHAVE = ["condicoes_pagamento"] as const;
const TIPOS: { valor: TipoCondicao; rotulo: string }[] = [
  { valor: "pagamento", rotulo: "Pagamento" },
  { valor: "frete", rotulo: "Frete" },
];

async function lerCondicoes(): Promise<CondicaoPagamento[]> {
  return lerTudo<CondicaoPagamento>((de, ate) =>
    banco.from("condicoes_pagamento").select("*").order("tipo").order("nome").range(de, ate),
  );
}

function nomeLivre(existentes: CondicaoPagamento[]): string {
  const nomes = new Set(existentes.map((c) => c.nome));
  if (!nomes.has("Nova condição")) return "Nova condição";
  for (let i = 2; ; i += 1) if (!nomes.has(`Nova condição ${i}`)) return `Nova condição ${i}`;
}

function pct(v: number | string | null): string {
  return `${Number(v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

export function TabelaCondicoes() {
  const qc = useQueryClient();
  const [importando, setImportando] = useState(false);
  const [paraExcluir, setParaExcluir] = useState<CondicaoPagamento | null>(null);

  const {
    data: condicoes,
    isLoading,
    isError,
    error,
  } = useQuery({ queryKey: CHAVE, queryFn: lerCondicoes });

  async function atualizar(id: string, mudanca: Partial<CondicaoPagamento>) {
    const anterior = qc.getQueryData<CondicaoPagamento[]>(CHAVE);
    qc.setQueryData<CondicaoPagamento[]>(CHAVE, (lista) =>
      (lista ?? []).map((c) => (c.id === id ? { ...c, ...mudanca } : c)),
    );
    const { error: erro } = await banco.from("condicoes_pagamento").update(mudanca).eq("id", id);
    if (erro) {
      qc.setQueryData(CHAVE, anterior);
      toast.error(`Não foi possível salvar: ${mensagemDeErro(erro)}`);
    }
  }

  async function adicionar() {
    const { error: erro } = await banco
      .from("condicoes_pagamento")
      .insert({ tipo: "pagamento", nome: nomeLivre(condicoes ?? []), descricao: "" });
    if (erro) {
      toast.error(`Não foi possível adicionar: ${mensagemDeErro(erro)}`);
      return;
    }
    await qc.invalidateQueries({ queryKey: CHAVE });
    toast.success("Condição adicionada. Clique nas células para preencher.");
  }

  async function excluir() {
    if (!paraExcluir) return;
    const { error: erro } = await banco
      .from("condicoes_pagamento")
      .delete()
      .eq("id", paraExcluir.id);
    setParaExcluir(null);
    if (erro) {
      toast.error(`Não foi possível excluir: ${mensagemDeErro(erro)}`);
      return;
    }
    await qc.invalidateQueries({ queryKey: CHAVE });
  }

  const importador = (
    <ImportarCsv
      aberto={importando}
      aoFechar={() => setImportando(false)}
      titulo="Importar condições de pagamento e frete"
      tabela="condicoes_pagamento"
      chaveConflito="nome"
      campos={CAMPOS_CONDICAO}
      aoConcluir={() => qc.invalidateQueries({ queryKey: CHAVE })}
    />
  );

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <p className="text-sm text-erro">
        Não foi possível carregar as condições. {mensagemDeErro(error)}
      </p>
    );
  }

  const lista = condicoes ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          O agente usa estas regras para explicar parcelamento, desconto no PIX e frete.
        </p>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => setImportando(true)}>
            <Upload aria-hidden />
            Importar CSV
          </Button>
          <Button onClick={adicionar}>
            <Plus aria-hidden />
            Adicionar
          </Button>
        </div>
      </div>

      {lista.length === 0 ? (
        <EmptyState
          titulo="Nenhuma condição cadastrada"
          descricao="Sem isso o agente não sabe dizer como o cliente paga nem quanto custa o frete. Adicione uma condição ou importe um CSV."
        />
      ) : (
        <Superficie semPadding className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-32">Tipo</TableHead>
                <TableHead className="min-w-[180px]">Nome</TableHead>
                <TableHead className="min-w-[220px]">Descrição</TableHead>
                <TableHead className="w-24 text-right">Parcelas</TableHead>
                <TableHead className="w-28 text-right">Juros/mês</TableHead>
                <TableHead className="w-28 text-right">Desconto</TableHead>
                <TableHead className="w-32 text-right">Mínimo</TableHead>
                <TableHead className="w-32 text-right">Valor</TableHead>
                <TableHead className="w-32">Regiões</TableHead>
                <TableHead className="w-16 text-center">Ativa</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lista.map((c) => (
                <TableRow key={c.id} className={c.ativo ? "" : "opacity-55"}>
                  <TableCell className="p-1">
                    <Select
                      value={c.tipo}
                      onValueChange={(tipo) => atualizar(c.id, { tipo: tipo as TipoCondicao })}
                    >
                      <SelectTrigger className="h-8" aria-label="Tipo">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TIPOS.map((t) => (
                          <SelectItem key={t.valor} value={t.valor}>
                            {t.rotulo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="p-1">
                    <CelulaEditavel
                      rotulo="Nome"
                      valor={c.nome}
                      tipo="texto"
                      className="font-medium"
                      aoSalvar={(v) => (v ? atualizar(c.id, { nome: String(v) }) : undefined)}
                    />
                  </TableCell>
                  <TableCell className="p-1">
                    <CelulaEditavel
                      rotulo="Descrição"
                      valor={c.descricao}
                      tipo="texto"
                      vazio="Explique a regra para o cliente"
                      aoSalvar={(v) => atualizar(c.id, { descricao: v == null ? null : String(v) })}
                    />
                  </TableCell>
                  <TableCell className="p-1">
                    <CelulaEditavel
                      rotulo="Parcelas"
                      valor={c.parcelas_max}
                      tipo="inteiro"
                      alinhar="direita"
                      className="num font-mono"
                      formatar={(v) => `${v}x`}
                      aoSalvar={(v) =>
                        atualizar(c.id, { parcelas_max: Math.max(1, Number(v ?? 1)) })
                      }
                    />
                  </TableCell>
                  <TableCell className="p-1">
                    <CelulaEditavel
                      rotulo="Juros ao mês"
                      valor={c.juros_mensal_pct}
                      tipo="numero"
                      alinhar="direita"
                      className="num font-mono"
                      formatar={pct}
                      aoSalvar={(v) => atualizar(c.id, { juros_mensal_pct: Number(v ?? 0) })}
                    />
                  </TableCell>
                  <TableCell className="p-1">
                    <CelulaEditavel
                      rotulo="Desconto"
                      valor={c.desconto_pct}
                      tipo="numero"
                      alinhar="direita"
                      className="num font-mono"
                      formatar={pct}
                      aoSalvar={(v) => atualizar(c.id, { desconto_pct: Number(v ?? 0) })}
                    />
                  </TableCell>
                  <TableCell className="p-1">
                    <CelulaEditavel
                      rotulo="Valor mínimo"
                      valor={c.valor_minimo}
                      tipo="numero"
                      alinhar="direita"
                      className="num font-mono"
                      formatar={moeda}
                      aoSalvar={(v) => atualizar(c.id, { valor_minimo: Number(v ?? 0) })}
                    />
                  </TableCell>
                  <TableCell className="p-1">
                    <CelulaEditavel
                      rotulo="Valor"
                      valor={c.valor}
                      tipo="numero"
                      alinhar="direita"
                      className="num font-mono"
                      formatar={moeda}
                      aoSalvar={(v) => atualizar(c.id, { valor: Number(v ?? 0) })}
                    />
                  </TableCell>
                  <TableCell className="p-1">
                    <CelulaEditavel
                      rotulo="Regiões"
                      valor={c.regioes}
                      tipo="texto"
                      vazio="todas"
                      aoSalvar={(v) =>
                        atualizar(c.id, { regioes: v == null ? "todas" : String(v) })
                      }
                    />
                  </TableCell>
                  <TableCell className="text-center">
                    <Switch
                      checked={c.ativo}
                      onCheckedChange={(ativo) => atualizar(c.id, { ativo })}
                      aria-label={`${c.nome}: ${c.ativo ? "ativa" : "inativa"}`}
                    />
                  </TableCell>
                  <TableCell className="p-1 text-center">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Excluir ${c.nome}`}
                      onClick={() => setParaExcluir(c)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Superficie>
      )}

      <AlertDialog open={!!paraExcluir} onOpenChange={(o) => !o && setParaExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{paraExcluir?.nome}”?</AlertDialogTitle>
            <AlertDialogDescription>
              O agente deixa de oferecer esta condição na hora. Não dá para desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              onClick={excluir}
              className="bg-erro/15 text-erro shadow-none ring-1 ring-inset ring-erro/30 hover:bg-erro/25"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {importador}
    </div>
  );
}
