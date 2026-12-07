// SDR Kit · painel lateral do pedido (Sheet de vidro): itens, pagamento, envio (rastreio) e cancelamento
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, MessageSquare, Truck, XCircle } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { banco, mensagemDeErro } from "@/lib/banco";
import { dataCompleta, moeda, nomeDoLead, telefoneBonito } from "@/lib/formatar";
import {
  STATUS_PAGAMENTO,
  STATUS_PEDIDO,
  type PedidoCompleto,
  type PedidoItem,
} from "@/types/pedidos";

interface Props {
  pedido: PedidoCompleto | null;
  aoFechar: () => void;
  /** Chamado depois de salvar envio ou cancelar (a lista recarrega). */
  aoAlterar?: () => void;
}

async function lerItens(pedidoId: string): Promise<PedidoItem[]> {
  const { data, error } = await banco
    .from("pedido_itens")
    .select("*")
    .eq("pedido_id", pedidoId)
    .order("nome");
  if (error) throw error;
  return (data ?? []) as PedidoItem[];
}

export async function copiarLink(link: string) {
  try {
    await navigator.clipboard.writeText(link);
    toast.success("Link copiado.");
  } catch {
    toast.error("Não foi possível copiar. Selecione o link e copie manualmente.");
  }
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="eyebrow">{titulo}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Itens({ pedido }: { pedido: PedidoCompleto }) {
  const { data, isLoading } = useQuery({
    queryKey: ["pedido_itens", pedido.id],
    queryFn: () => lerItens(pedido.id),
  });
  if (isLoading) return <Skeleton className="h-16 w-full" />;
  const itens = data ?? [];
  return (
    <div className="overflow-hidden rounded-md border border-border bg-card shadow-realce">
      {itens.length === 0 ? (
        <p className="p-3 text-sm text-muted-foreground">Sem itens registrados.</p>
      ) : (
        <ul className="divide-y divide-border">
          {itens.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{i.nome}</p>
                <p className="num font-mono text-[11px] text-muted-foreground">
                  {i.quantidade} × {moeda(i.preco_unitario)} · {i.sku}
                </p>
              </div>
              <span className="num shrink-0 font-mono">
                {moeda(i.quantidade * Number(i.preco_unitario))}
              </span>
            </li>
          ))}
        </ul>
      )}
      <dl className="space-y-1 border-t border-border bg-input/60 px-3 py-2 text-sm">
        <div className="flex justify-between text-muted-foreground">
          <dt>Subtotal</dt>
          <dd className="num font-mono">{moeda(pedido.subtotal)}</dd>
        </div>
        {Number(pedido.desconto) > 0 && (
          <div className="flex justify-between text-muted-foreground">
            <dt>Desconto</dt>
            <dd className="num font-mono">− {moeda(pedido.desconto)}</dd>
          </div>
        )}
        <div className="flex justify-between text-muted-foreground">
          <dt>Frete</dt>
          <dd className="num font-mono">
            {Number(pedido.frete) > 0 ? moeda(pedido.frete) : "grátis"}
          </dd>
        </div>
        <div className="flex justify-between font-medium">
          <dt>Total</dt>
          <dd className="num font-mono text-primary">{moeda(pedido.total)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Pagamento({ pedido }: { pedido: PedidoCompleto }) {
  const pg = pedido.pagamento;
  if (!pg) {
    return (
      <p className="text-sm text-muted-foreground">
        Nenhum link de pagamento gerado ainda.
        {pedido.forma_pagamento ? ` Forma combinada: ${pedido.forma_pagamento}.` : ""}
      </p>
    );
  }
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm">
      <div>
        <dt className="text-xs text-muted-foreground">Situação</dt>
        <dd className="font-medium">{STATUS_PAGAMENTO[pg.status] ?? pg.status}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Forma</dt>
        <dd className="font-medium">{pedido.forma_pagamento || "—"}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Confirmado em</dt>
        <dd className="num font-mono text-xs">
          {pg.confirmado_em ? dataCompleta(pg.confirmado_em) : "ainda não"}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Valor</dt>
        <dd className="num font-mono">{moeda(pg.valor)}</dd>
      </div>
      {pg.link && (
        <div className="col-span-2 flex items-center gap-2">
          <Input
            value={pg.link}
            readOnly
            className="h-8 font-mono text-xs"
            aria-label="Link de pagamento"
          />
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 shrink-0"
            aria-label="Copiar link"
            onClick={() => copiarLink(pg.link ?? "")}
          >
            <Copy className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" asChild>
            <a href={pg.link} target="_blank" rel="noopener noreferrer" aria-label="Abrir link">
              <ExternalLink className="h-4 w-4" />
            </a>
          </Button>
        </div>
      )}
    </dl>
  );
}

function Envio({ pedido, aoSalvar }: { pedido: PedidoCompleto; aoSalvar: () => void }) {
  const [transportadora, setTransportadora] = useState("");
  const [codigo, setCodigo] = useState("");
  const [url, setUrl] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    setTransportadora(pedido.envio?.transportadora ?? "");
    setCodigo(pedido.envio?.codigo_rastreio ?? "");
    setUrl(pedido.envio?.url_rastreio ?? "");
  }, [
    pedido.id,
    pedido.envio?.transportadora,
    pedido.envio?.codigo_rastreio,
    pedido.envio?.url_rastreio,
  ]);

  if (pedido.status === "aguardando_pagamento" || pedido.status === "cancelado") {
    return (
      <p className="text-sm text-muted-foreground">
        {pedido.status === "cancelado"
          ? "Pedido cancelado: sem envio."
          : "O envio fica disponível depois que o pagamento for confirmado."}
      </p>
    );
  }

  async function salvar() {
    const codigoLimpo = codigo.trim();
    if (!codigoLimpo) {
      toast.error("Informe o código de rastreio.");
      return;
    }
    setSalvando(true);
    const { error } = await banco.from("envios").upsert(
      {
        pedido_id: pedido.id,
        transportadora: transportadora.trim() || null,
        codigo_rastreio: codigoLimpo,
        url_rastreio: url.trim() || null,
      },
      { onConflict: "pedido_id" },
    );
    setSalvando(false);
    if (error) {
      toast.error(`Não foi possível salvar o envio: ${mensagemDeErro(error)}`);
      return;
    }
    toast.success("Envio salvo. O cliente recebe a mensagem com o rastreio.");
    aoSalvar();
  }

  return (
    <div className="space-y-3">
      {pedido.envio?.status === "enviado" && (
        <p className="flex items-center gap-2 text-sm text-primary">
          <Truck className="h-4 w-4" aria-hidden />
          Enviado
          {pedido.envio.notificado_em
            ? ` · cliente avisado em ${dataCompleta(pedido.envio.notificado_em)}`
            : ""}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="transportadora">Transportadora</Label>
          <Input
            id="transportadora"
            value={transportadora}
            onChange={(e) => setTransportadora(e.target.value)}
            placeholder="Correios, Jadlog…"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rastreio">Código de rastreio</Label>
          <Input
            id="rastreio"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            placeholder="AA123456789BR"
            className="font-mono"
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="url-rastreio">Endereço de rastreio (opcional)</Label>
          <Input
            id="url-rastreio"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Deixe vazio para usar o rastreio dos Correios"
            className="font-mono text-xs"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Ao salvar o código, o pedido passa para Enviado e o cliente recebe uma mensagem com o
        rastreio.
      </p>
      <Button onClick={salvar} disabled={salvando}>
        <Truck aria-hidden />
        {salvando ? "Salvando…" : "Salvar envio"}
      </Button>
    </div>
  );
}

export function DetalhePedido({ pedido, aoFechar, aoAlterar }: Props) {
  const qc = useQueryClient();
  const [confirmando, setConfirmando] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  async function cancelar() {
    if (!pedido) return;
    setCancelando(true);
    const { error } = await banco
      .from("pedidos")
      .update({ status: "cancelado" })
      .eq("id", pedido.id);
    if (error) {
      setCancelando(false);
      toast.error(`Não foi possível cancelar: ${mensagemDeErro(error)}`);
      return;
    }
    await banco.from("lead_eventos").insert({
      lead_id: pedido.lead_id,
      tipo: "pedido_cancelado",
      descricao: `Pedido #${pedido.numero} cancelado pelo vendedor`,
      dados: { pedido_id: pedido.id, numero: pedido.numero, por: "vendedor" },
    });
    setCancelando(false);
    setConfirmando(false);
    toast.success(`Pedido #${pedido.numero} cancelado.`);
    void qc.invalidateQueries({ queryKey: ["lead_eventos", pedido.lead_id] });
    aoAlterar?.();
  }

  const status = pedido
    ? (STATUS_PEDIDO[pedido.status] ?? { rotulo: String(pedido.status ?? ""), classe: "" })
    : null;
  const podeCancelar = pedido && pedido.status !== "cancelado" && pedido.status !== "entregue";

  return (
    <Sheet open={!!pedido} onOpenChange={(aberto) => !aberto && aoFechar()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl">
        {pedido && status && (
          <>
            <SheetHeader className="space-y-3 border-b border-border-forte bg-input/40 p-6 pr-14">
              <p className="eyebrow">Pedido</p>
              <div className="flex flex-wrap items-center gap-3">
                <SheetTitle className="titulo-pagina">
                  <span className="text-muted-foreground">#</span>
                  <span className="num">{pedido.numero}</span>
                </SheetTitle>
                <Badge className={status.classe}>{status.rotulo}</Badge>
              </div>
              <SheetDescription>
                {nomeDoLead(pedido.lead)} ·{" "}
                <span className="num font-mono">{telefoneBonito(pedido.lead?.telefone)}</span> ·
                criado em <span className="num font-mono">{dataCompleta(pedido.criado_em)}</span>
              </SheetDescription>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" asChild>
                  <Link to="/conversas" search={{ lead: pedido.lead_id }}>
                    <MessageSquare aria-hidden />
                    Abrir conversa
                  </Link>
                </Button>
                {podeCancelar && (
                  <Button
                    variant="outline"
                    className="text-erro hover:text-erro"
                    onClick={() => setConfirmando(true)}
                    disabled={cancelando}
                  >
                    <XCircle aria-hidden />
                    Cancelar pedido
                  </Button>
                )}
              </div>
            </SheetHeader>

            <div className="space-y-7 p-6">
              <Secao titulo="Itens">
                <Itens pedido={pedido} />
              </Secao>
              <Secao titulo="Pagamento">
                <Pagamento pedido={pedido} />
              </Secao>
              <Secao titulo="Envio">
                <Envio pedido={pedido} aoSalvar={() => aoAlterar?.()} />
              </Secao>
              {pedido.observacao && (
                <Secao titulo="Observação">
                  <p className="whitespace-pre-wrap text-sm">{pedido.observacao}</p>
                </Secao>
              )}
            </div>
          </>
        )}
      </SheetContent>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar o pedido #{pedido?.numero}?</AlertDialogTitle>
            <AlertDialogDescription>
              O pedido fica como cancelado e sai da fila de envio. Se já houver pagamento, o estorno
              é feito por você na plataforma de pagamento.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={cancelar}
              className="bg-erro/15 text-erro shadow-none ring-1 ring-inset ring-erro/30 hover:bg-erro/25"
            >
              Cancelar pedido
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
