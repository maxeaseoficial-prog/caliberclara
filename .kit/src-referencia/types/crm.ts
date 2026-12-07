// SDR Kit · vocabulário do funil (etapa, temperatura, sentimento, objeção) e eventos do lead.
// O tipo Lead vem de @/types/sdr (mesmo desenho da tabela leads).

export type Etapa =
  | "novo"
  | "em_qualificacao"
  | "qualificado"
  | "link_enviado"
  | "pago"
  | "enviado"
  | "em_nutricao"
  | "perdido";

/** Ordem das colunas do CRM. Nunca renomear o valor: é o mesmo em todo o kit. */
export const ETAPAS: { valor: Etapa; rotulo: string }[] = [
  { valor: "novo", rotulo: "Novo" },
  { valor: "em_qualificacao", rotulo: "Em qualificação" },
  { valor: "qualificado", rotulo: "Qualificado" },
  { valor: "link_enviado", rotulo: "Link enviado" },
  { valor: "pago", rotulo: "Pago" },
  { valor: "enviado", rotulo: "Enviado" },
  { valor: "em_nutricao", rotulo: "Em nutrição" },
  { valor: "perdido", rotulo: "Perdido" },
];

export function rotuloEtapa(etapa: string | null | undefined): string {
  return ETAPAS.find((e) => e.valor === etapa)?.rotulo ?? etapa ?? "";
}

export type Temperatura = "frio" | "morno" | "quente";

/**
 * Como cada temperatura aparece: `borda` (borda esquerda do cartão), `selo` (classes do Badge)
 * e `tom` (para <Pill tom> e <ScoreAnel temperatura>). Só tokens do design system.
 */
export const TEMPERATURAS: Record<
  Temperatura,
  { rotulo: string; borda: string; selo: string; tom: Temperatura }
> = {
  frio: {
    rotulo: "Frio",
    borda: "border-l-frio",
    selo: "bg-frio/15 text-frio ring-frio/25",
    tom: "frio",
  },
  morno: {
    rotulo: "Morno",
    borda: "border-l-morno",
    selo: "bg-morno/15 text-morno ring-morno/25",
    tom: "morno",
  },
  quente: {
    rotulo: "Quente",
    borda: "border-l-quente",
    selo: "bg-quente/15 text-quente ring-quente/25",
    tom: "quente",
  },
};

export function temperaturaDe(valor: string | null | undefined): Temperatura {
  return valor === "morno" || valor === "quente" ? valor : "frio";
}

export const SENTIMENTOS: Record<string, string> = {
  positivo: "Animado",
  neutro: "Neutro",
  negativo: "Insatisfeito",
  frustrado: "Frustrado",
};

export const OBJECOES: Record<string, string> = {
  preco: "Preço",
  prazo: "Prazo",
  confianca: "Confiança",
  indecisao: "Indecisão",
  nenhuma: "Nenhuma",
};

// O desenho da tabela lead_eventos vive em types/sdr.ts; reexportado aqui para as telas do CRM.
export type { LeadEvento } from "@/types/sdr";
