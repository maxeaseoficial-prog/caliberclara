// SDR Kit · Pedidos: lista com filtro por situação, link de pagamento e detalhe com envio e cancelamento
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, PageHeader, Superficie } from "@/components/ui-kit";
import { DetalhePedido, copiarLink } from "@/components/pedidos/DetalhePedido";
import { banco, mensagemDeErro } from "@/lib/banco";
import { dataHora, moeda, nomeDoLead, telefoneBonito } from "@/lib/formatar";
import {
  ORDEM_STATUS,
  STATUS_PEDIDO,
  type Envio,
  type Pagamento,
  type PedidoCompleto,
  type StatusPedido,
} from "@/types/pedidos";

export const Route = createFileRoute("/_app/pedidos")({
  head: () => ({ meta: [{ title: "Pedidos · SDR Kit" }] }),
  component: Pedidos,
});

const TODOS = "__todos__";
const LIMITE = 500;
const ATUALIZAR_A_CADA_MS = 30_000;

type LinhaBruta = Omit<PedidoCompleto, "pagamento" | "envio"> & {
  pagamentos?: Pagamento[] | null;
  envios?: Envio | Envio[] | null;
};

function normalizar(linha: LinhaBruta): PedidoCompleto {
  const { pagamentos, envios, ...pedido } = linha;
  const pagamento =
    [...(pagamentos ?? [])].sort((a, b) => b.criado_em.localeCompare(a.criado_em))[0] ?? null;
  const envio = Array.isArray(envios) ? (envios[0] ?? null) : (envios ?? null);
  return { ...pedido, pagamento, envio };
}

async function lerPedidos(status: string): Promise<PedidoCompleto[]> {
  let consulta = banco
    .from("pedidos")
    .select("*, lead:leads(nome, nome_whatsapp, telefone), pagamentos(*), envios(*)")
    .order("criado_em", { ascending: false })
    .limit(LIMITE);
  if (status !== TODOS) consulta = consulta.eq("status", status);
  const { data, error } = await consulta;
  if (error) throw error;
  return ((data ?? []) as LinhaBruta[]).map(normalizar);
}

function Pedidos() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<string>(TODOS);
  const [pedidoAbertoId, setPedidoAbertoId] = useState<string | null>(null);

  const chave = useMemo(() => ["pedidos", status] as const, [status]);
  const {
    data: pedidos,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: chave,
    queryFn: () => lerPedidos(status),
    refetchInterval: ATUALIZAR_A_CADA_MS,
  });

  useEffect(() => {
    const canal = banco
      .channel("pedidos-lista")
      .on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, () => {
        void qc.invalidateQueries({ queryKey: ["pedidos"] });
      })
      .subscribe();
    return () => {
      void banco.removeChannel(canal);
    };
  }, [qc]);

  const pedidoAberto = useMemo(
    () => (pedidos ?? []).find((p) => p.id === pedidoAbertoId) ?? null,
    [pedidos, pedidoAbertoId],
  );
  const recarregar = () => void qc.invalidateQueries({ queryKey: ["pedidos"] });

  return (
    <div className="animate-surgir mx-auto max-w-6xl space-y-6 p-6">
      <PageHeader
        eyebrow="Loja"
        titulo="Pedidos"
        descricao="Cada pedido que o agente fechou. Clique numa linha para ver itens, pagamento e envio."
        acoes={
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-56" aria-label="Filtrar por situação">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todas as situações</SelectItem>
              {ORDEM_STATUS.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_PEDIDO[s].rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      )}

      {isError && (
        <p className="text-sm text-erro">
          Não foi possível carregar os pedidos. {mensagemDeErro(error)}
        </p>
      )}

      {!isLoading && !isError && (pedidos ?? []).length === 0 && (
        <EmptyState
          titulo={status === TODOS ? "Nenhum pedido ainda" : "Nenhum pedido nesta situação"}
          descricao={
            status === TODOS
              ? "Quando o agente fechar uma venda e gerar o link de pagamento, o pedido aparece aqui."
              : "Troque o filtro para ver os outros pedidos."
          }
        />
      )}

      {!isLoading && !isError && (pedidos ?? []).length > 0 && (
        <Superficie semPadding className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-20">Nº</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead className="w-48">Situação</TableHead>
                <TableHead className="w-32 text-right">Total</TableHead>
                <TableHead className="w-36">Pagamento</TableHead>
                <TableHead className="w-28 text-center">Link</TableHead>
                <TableHead className="w-32">Criado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(pedidos ?? []).map((p) => {
                const situacao = STATUS_PEDIDO[p.status as StatusPedido] ?? {
                  rotulo: p.status,
                  classe: "",
                };
                const link = p.pagamento?.link ?? null;
                return (
                  <TableRow
                    key={p.id}
                    className="cursor-pointer"
                    onClick={() => setPedidoAbertoId(p.id)}
                  >
                    <TableCell className="num font-mono text-xs text-muted-foreground">
                      #{p.numero}
                    </TableCell>
                    <TableCell>
                      <p className="font-medium leading-tight">{nomeDoLead(p.lead)}</p>
                      <p className="num font-mono text-[11px] text-muted-foreground">
                        {telefoneBonito(p.lead?.telefone)}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge className={situacao.classe}>{situacao.rotulo}</Badge>
                    </TableCell>
                    <TableCell className="num text-right font-mono font-medium">
                      {moeda(p.total)}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {p.forma_pagamento || "—"}
                    </TableCell>
                    <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                      {link ? (
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            aria-label="Copiar link de pagamento"
                            onClick={() => copiarLink(link)}
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                            <a
                              href={link}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="Abrir link de pagamento"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="num font-mono text-xs text-muted-foreground">
                      {dataHora(p.criado_em)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Superficie>
      )}

      <DetalhePedido
        pedido={pedidoAberto}
        aoFechar={() => setPedidoAbertoId(null)}
        aoAlterar={recarregar}
      />
    </div>
  );
}
