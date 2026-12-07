// SDR Kit · aba Produtos: busca, filtro por categoria, avisos de estoque, edição inline e importação por CSV
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { Pill } from "@/components/ui-kit/Pill";
import { Superficie } from "@/components/ui-kit/Superficie";
import { banco, lerTudo, mensagemDeErro } from "@/lib/banco";
import { moeda } from "@/lib/formatar";
import { semAcento } from "@/lib/normalizar";
import { ESTOQUE_BAIXO, type Produto } from "@/types/catalogo";
import { CAMPOS_PRODUTO } from "./camposImportacao";
import { CelulaEditavel } from "./CelulaEditavel";
import { ImportarCsv } from "./ImportarCsv";

const TODAS = "__todas__";
const CHAVE = ["produtos"] as const;

async function lerProdutos(): Promise<Produto[]> {
  return lerTudo<Produto>((de, ate) =>
    banco.from("produtos").select("*").order("nome").range(de, ate),
  );
}

function SeloEstoque({ estoque }: { estoque: number }) {
  if (estoque <= 0)
    return (
      <Pill tom="erro" tamanho="sm" ponto>
        Sem estoque
      </Pill>
    );
  if (estoque <= ESTOQUE_BAIXO)
    return (
      <Pill tom="morno" tamanho="sm" ponto>
        Estoque baixo
      </Pill>
    );
  return null;
}

export function TabelaProdutos() {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState(TODAS);
  const [importando, setImportando] = useState(false);

  const {
    data: produtos,
    isLoading,
    isError,
    error,
  } = useQuery({ queryKey: CHAVE, queryFn: lerProdutos });

  const categorias = useMemo(() => {
    const set = new Set(
      (produtos ?? []).map((p) => p.categoria?.trim()).filter((c): c is string => !!c),
    );
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [produtos]);

  const visiveis = useMemo(() => {
    const termo = semAcento(busca);
    return (produtos ?? []).filter((p) => {
      if (categoria !== TODAS && (p.categoria?.trim() ?? "") !== categoria) return false;
      if (!termo) return true;
      return semAcento(p.nome).includes(termo) || semAcento(p.sku).includes(termo);
    });
  }, [produtos, busca, categoria]);

  async function atualizar(id: string, mudanca: Partial<Produto>) {
    const anterior = qc.getQueryData<Produto[]>(CHAVE);
    qc.setQueryData<Produto[]>(CHAVE, (lista) =>
      (lista ?? []).map((p) => (p.id === id ? { ...p, ...mudanca } : p)),
    );
    const { error: erro } = await banco.from("produtos").update(mudanca).eq("id", id);
    if (erro) {
      qc.setQueryData(CHAVE, anterior);
      toast.error(`Não foi possível salvar: ${mensagemDeErro(erro)}`);
    }
  }

  const importador = (
    <ImportarCsv
      aberto={importando}
      aoFechar={() => setImportando(false)}
      titulo="Importar produtos"
      tabela="produtos"
      chaveConflito="sku"
      campos={CAMPOS_PRODUTO}
      aoConcluir={() => qc.invalidateQueries({ queryKey: CHAVE })}
    />
  );

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <p className="text-sm text-erro">
        Não foi possível carregar os produtos. {mensagemDeErro(error)}
      </p>
    );
  }

  if ((produtos ?? []).length === 0) {
    return (
      <>
        <EmptyState
          titulo="Nenhum produto ainda"
          descricao="O agente só oferece o que está aqui. Importe um CSV com as colunas sku, nome, preco e estoque para começar."
          acao={
            <Button onClick={() => setImportando(true)}>
              <Upload aria-hidden />
              Importar CSV
            </Button>
          }
        />
        {importador}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome ou código"
            className="pl-9"
            aria-label="Buscar produto"
          />
        </div>
        <Select value={categoria} onValueChange={setCategoria}>
          <SelectTrigger className="w-52" aria-label="Filtrar por categoria">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODAS}>Todas as categorias</SelectItem>
            {categorias.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="num font-mono text-xs text-muted-foreground">
          {visiveis.length} de {(produtos ?? []).length}
        </span>
        <Button variant="outline" onClick={() => setImportando(true)} className="ml-auto">
          <Upload aria-hidden />
          Importar CSV
        </Button>
      </div>

      <Superficie semPadding className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-32">Código</TableHead>
              <TableHead>Produto</TableHead>
              <TableHead className="w-32 text-right">Preço</TableHead>
              <TableHead className="w-32 text-right">No PIX</TableHead>
              <TableHead className="w-44 text-right">Estoque</TableHead>
              <TableHead className="w-24 text-right">Prazo</TableHead>
              <TableHead className="w-20 text-center">Ativo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visiveis.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  Nada encontrado para “{busca}”.
                </TableCell>
              </TableRow>
            )}
            {visiveis.map((p) => (
              <TableRow key={p.id} className={p.ativo ? "" : "opacity-55"}>
                <TableCell className="num font-mono text-xs text-muted-foreground">
                  {p.sku}
                </TableCell>
                <TableCell>
                  <p className="font-medium leading-tight">{p.nome}</p>
                  {p.categoria && <p className="text-xs text-muted-foreground">{p.categoria}</p>}
                </TableCell>
                <TableCell className="p-1 text-right">
                  <CelulaEditavel
                    rotulo="Preço"
                    valor={p.preco}
                    tipo="numero"
                    alinhar="direita"
                    formatar={moeda}
                    className="num font-mono"
                    aoSalvar={(v) => atualizar(p.id, { preco: Number(v ?? 0) })}
                  />
                </TableCell>
                <TableCell className="p-1 text-right">
                  <CelulaEditavel
                    rotulo="Preço no PIX"
                    valor={p.preco_pix}
                    tipo="numero"
                    alinhar="direita"
                    formatar={moeda}
                    vazio="igual ao preço"
                    className="num font-mono"
                    aoSalvar={(v) => atualizar(p.id, { preco_pix: v == null ? null : Number(v) })}
                  />
                </TableCell>
                <TableCell className="p-1">
                  <div className="flex items-center justify-end gap-2">
                    <SeloEstoque estoque={p.estoque} />
                    <div className="w-20">
                      <CelulaEditavel
                        rotulo="Estoque"
                        valor={p.estoque}
                        tipo="inteiro"
                        alinhar="direita"
                        className="num font-mono"
                        aoSalvar={(v) => atualizar(p.id, { estoque: Math.max(0, Number(v ?? 0)) })}
                      />
                    </div>
                  </div>
                </TableCell>
                <TableCell className="num text-right font-mono text-xs text-muted-foreground">
                  {p.prazo_envio_dias} {p.prazo_envio_dias === 1 ? "dia" : "dias"}
                </TableCell>
                <TableCell className="text-center">
                  <Switch
                    checked={p.ativo}
                    onCheckedChange={(ativo) => atualizar(p.id, { ativo })}
                    aria-label={`${p.nome}: ${p.ativo ? "ativo" : "inativo"}`}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Superficie>
      {importador}
    </div>
  );
}
