// SDR Kit · Onboarding › passo 2, Catálogo: importar CSV de produtos e condições ou usar o
// catálogo de exemplo (Aurora Tech). Mostra a contagem atual.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Loader2, Package, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tile } from "@/components/ui-kit/Tile";
import { CAMPOS_CONDICAO, CAMPOS_PRODUTO } from "@/components/catalogo/camposImportacao";
import { ImportarCsv } from "@/components/catalogo/ImportarCsv";
import { banco, mensagemDeErro } from "@/lib/banco";
import { NOME_LOJA_EXEMPLO, instalarCatalogoExemplo } from "@/lib/exemplo-catalogo";
import type { PropsPasso } from "@/lib/onboarding";

type Importacao = "produtos" | "condicoes" | null;

async function contar(tabela: string): Promise<number> {
  const { count, error } = await banco.from(tabela).select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function lerCidade(): Promise<string | null> {
  const { data, error } = await banco
    .from("configuracoes")
    .select("cidade")
    .eq("id", 1)
    .maybeSingle();
  if (error) return null;
  return (data as { cidade?: string | null } | null)?.cidade ?? null;
}

function Contador({
  rotulo,
  icone,
  quantidade,
  carregando,
  erro,
}: {
  rotulo: string;
  icone: typeof Package;
  quantidade: number | undefined;
  carregando: boolean;
  erro: boolean;
}) {
  const Icone = icone;
  if (carregando) return <Skeleton className="h-[108px]" />;
  const valor = erro ? "—" : (quantidade ?? 0);
  return (
    <Tile
      rotulo={rotulo}
      valor={valor}
      tom={typeof valor === "number" && valor > 0 ? "primario" : "neutro"}
      icone={<Icone />}
      ajuda={typeof valor === "number" && valor === 0 ? "Nada cadastrado ainda" : undefined}
    />
  );
}

export function PassoCatalogo({ registrarSalvar }: PropsPasso) {
  const qc = useQueryClient();
  const [importando, setImportando] = useState<Importacao>(null);
  const [instalando, setInstalando] = useState(false);

  const produtos = useQuery({
    queryKey: ["produtos", "contagem"],
    queryFn: () => contar("produtos"),
  });
  const condicoes = useQuery({
    queryKey: ["condicoes_pagamento", "contagem"],
    queryFn: () => contar("condicoes_pagamento"),
  });
  const cidade = useQuery({ queryKey: ["configuracoes", "cidade"], queryFn: lerCidade });

  useEffect(() => {
    if (produtos.isError)
      toast.error(`Não foi possível contar os produtos: ${mensagemDeErro(produtos.error)}`);
  }, [produtos.isError, produtos.error]);

  useEffect(() => {
    // Nada a gravar aqui: importar e usar o exemplo já gravam na hora.
    registrarSalvar(async () => true);
  }, [registrarSalvar]);

  const recarregar = () => {
    void qc.invalidateQueries({ queryKey: ["produtos"] });
    void qc.invalidateQueries({ queryKey: ["condicoes_pagamento"] });
  };

  async function usarExemplo() {
    setInstalando(true);
    try {
      const r = await instalarCatalogoExemplo(cidade.data ?? null);
      toast.success(
        `${r.produtos} produtos e ${r.condicoes} condições da ${NOME_LOJA_EXEMPLO} gravados. Edite à vontade em Catálogo.`,
      );
      recarregar();
    } catch (e) {
      toast.error(`Não foi possível gravar o exemplo: ${mensagemDeErro(e)}`);
    } finally {
      setInstalando(false);
    }
  }

  const semProdutos = !produtos.isLoading && !produtos.isError && (produtos.data ?? 0) === 0;

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        A atendente só oferece o que está no catálogo, e usa as condições para explicar
        parcelamento, desconto no PIX e frete. Importe uma planilha (CSV) ou comece com o exemplo e
        edite depois em Catálogo.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <Contador
          rotulo="Produtos"
          icone={Package}
          quantidade={produtos.data}
          carregando={produtos.isLoading}
          erro={produtos.isError}
        />
        <Contador
          rotulo="Condições de pagamento e frete"
          icone={CreditCard}
          quantidade={condicoes.data}
          carregando={condicoes.isLoading}
          erro={condicoes.isError}
        />
      </div>

      {semProdutos && (
        <p className="rounded-md bg-morno/10 px-3 py-2 text-sm text-morno ring-1 ring-inset ring-morno/25">
          Sem produtos a atendente não tem o que oferecer. Você pode importar agora ou depois, em
          Catálogo.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setImportando("produtos")}>
          <Upload aria-hidden />
          Importar produtos (CSV)
        </Button>
        <Button variant="outline" onClick={() => setImportando("condicoes")}>
          <Upload aria-hidden />
          Importar condições (CSV)
        </Button>
        <Button onClick={() => void usarExemplo()} disabled={instalando}>
          {instalando ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
          Usar catálogo de exemplo
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        O exemplo é a loja fictícia {NOME_LOJA_EXEMPLO}: 25 produtos de eletrônicos e 8 condições
        (PIX, cartão, boleto, frete e retirada). Produtos com o mesmo código e condições com o mesmo
        nome são atualizados, não duplicados.
      </p>

      <ImportarCsv
        aberto={importando === "produtos"}
        aoFechar={() => setImportando(null)}
        titulo="Importar produtos"
        tabela="produtos"
        chaveConflito="sku"
        campos={CAMPOS_PRODUTO}
        aoConcluir={recarregar}
      />
      <ImportarCsv
        aberto={importando === "condicoes"}
        aoFechar={() => setImportando(null)}
        titulo="Importar condições de pagamento e frete"
        tabela="condicoes_pagamento"
        chaveConflito="nome"
        campos={CAMPOS_CONDICAO}
        aoConcluir={recarregar}
      />
    </div>
  );
}

export default PassoCatalogo;
