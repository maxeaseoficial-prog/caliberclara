// SDR Kit · tipos da etapa 5: pedidos, itens, pagamentos e envios
import type { Lead } from "@/types/sdr";

export type StatusPedido = "aguardando_pagamento" | "pago" | "enviado" | "entregue" | "cancelado";

/** `classe` são classes do design system para o Badge (pílula com ring). Só tokens. */
export const STATUS_PEDIDO: Record<StatusPedido, { rotulo: string; classe: string }> = {
  aguardando_pagamento: {
    rotulo: "Aguardando pagamento",
    classe: "bg-morno/15 text-morno ring-morno/25",
  },
  pago: { rotulo: "Pago", classe: "bg-primary/15 text-primary ring-primary/25" },
  enviado: { rotulo: "Enviado", classe: "bg-frio/15 text-frio ring-frio/25" },
  entregue: { rotulo: "Entregue", classe: "bg-accent text-muted-foreground ring-border" },
  cancelado: { rotulo: "Cancelado", classe: "bg-erro/15 text-erro ring-erro/30" },
};

export const ORDEM_STATUS: StatusPedido[] = [
  "aguardando_pagamento",
  "pago",
  "enviado",
  "entregue",
  "cancelado",
];

export interface Pedido {
  id: string;
  numero: number;
  lead_id: string;
  status: StatusPedido;
  subtotal: number;
  desconto: number;
  frete: number;
  total: number;
  forma_pagamento: string | null;
  observacao: string | null;
  criado_em: string;
  pago_em: string | null;
  atualizado_em: string;
}

export interface PedidoItem {
  id: string;
  pedido_id: string;
  produto_id: string | null;
  sku: string;
  nome: string;
  quantidade: number;
  preco_unitario: number;
}

export type StatusPagamento = "pendente" | "pago" | "cancelado" | "estornado";

export const STATUS_PAGAMENTO: Record<StatusPagamento, string> = {
  pendente: "Aguardando",
  pago: "Pago",
  cancelado: "Cancelado",
  estornado: "Estornado",
};

export interface Pagamento {
  id: string;
  pedido_id: string;
  provedor: string;
  id_externo: string | null;
  link: string | null;
  status: StatusPagamento;
  valor: number;
  criado_em: string;
  confirmado_em: string | null;
}

export interface Envio {
  id: string;
  pedido_id: string;
  transportadora: string | null;
  codigo_rastreio: string | null;
  url_rastreio: string | null;
  status: "preparando" | "enviado" | "entregue";
  notificado_em: string | null;
  atualizado_em: string;
}

export type LeadDoPedido = Pick<Lead, "nome" | "nome_whatsapp" | "telefone">;

export interface PedidoCompleto extends Pedido {
  lead: LeadDoPedido | null;
  /** O pagamento mais recente do pedido, se houver. */
  pagamento: Pagamento | null;
  envio: Envio | null;
}
