// SDR Kit · como cada tipo de evento do lead aparece na linha do tempo (ícone e resumo dos dados)
import {
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  CircleDot,
  CreditCard,
  Gauge,
  Hand,
  MessageSquare,
  Repeat,
  ShoppingBag,
  Truck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cortar } from "@/lib/formatar";
import { rotuloEtapa, type LeadEvento } from "@/types/crm";

/** Cor = classe de texto do design system (a bolinha do trilho usa a mesma cor a 15%). */
const ICONES: { prefixo: string; icone: LucideIcon; cor: string }[] = [
  { prefixo: "ferramenta", icone: Wrench, cor: "text-frio" },
  { prefixo: "etapa", icone: ArrowRightLeft, cor: "text-primary" },
  { prefixo: "score", icone: Gauge, cor: "text-morno" },
  { prefixo: "regua", icone: Repeat, cor: "text-regua" },
  { prefixo: "erro", icone: AlertTriangle, cor: "text-erro" },
  { prefixo: "mensagem", icone: MessageSquare, cor: "text-muted-foreground" },
  { prefixo: "pedido", icone: ShoppingBag, cor: "text-primary" },
  { prefixo: "pagamento", icone: CreditCard, cor: "text-primary" },
  { prefixo: "envio", icone: Truck, cor: "text-primary" },
  { prefixo: "humano", icone: Hand, cor: "text-humano" },
  { prefixo: "atendimento", icone: Hand, cor: "text-humano" },
  { prefixo: "assumido", icone: Hand, cor: "text-humano" },
  { prefixo: "devolvido", icone: Hand, cor: "text-humano" },
  { prefixo: "transfer", icone: Hand, cor: "text-humano" },
  { prefixo: "nao_contatar", icone: Ban, cor: "text-erro" },
  { prefixo: "contato_liberado", icone: Ban, cor: "text-muted-foreground" },
];

export function iconeDoEvento(tipo: string | null | undefined): { icone: LucideIcon; cor: string } {
  const t = tipo ?? "";
  const achado = ICONES.find((i) => t.startsWith(i.prefixo));
  return achado ?? { icone: CircleDot, cor: "text-muted-foreground" };
}

/** "etapa_alterada" → "Etapa alterada". */
export function tituloDoEvento(tipo: string | null | undefined): string {
  const texto = (tipo ?? "").replace(/_/g, " ").trim();
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : "Evento";
}

function texto(valor: unknown): string {
  if (valor == null) return "";
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" || typeof valor === "boolean") return String(valor);
  if (Array.isArray(valor)) return valor.map(texto).join(", ");
  if (typeof valor === "object") {
    return Object.entries(valor as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${texto(v)}`)
      .join(", ");
  }
  return "";
}

function primeiro(dados: Record<string, unknown>, chaves: string[]): unknown {
  for (const c of chaves) if (dados[c] != null && dados[c] !== "") return dados[c];
  return undefined;
}

const MAXIMO = 160;

/** Uma linha curta com o que importa do `dados`, ou null quando não há nada a dizer. */
export function resumoDoEvento(evento: LeadEvento): string | null {
  const dados = evento.dados && typeof evento.dados === "object" ? evento.dados : {};
  const tipo = evento.tipo ?? "";

  if (tipo.startsWith("ferramenta")) {
    const nome = texto(primeiro(dados, ["ferramenta", "nome", "tool", "funcao"]));
    const args = primeiro(dados, ["args", "argumentos", "parametros", "entrada", "input"]);
    const resultado = texto(primeiro(dados, ["resultado", "saida", "retorno"]));
    const chamada = nome ? `${nome}(${cortar(texto(args), 100)})` : cortar(texto(args), 100);
    return (
      cortar([chamada, resultado ? `→ ${resultado}` : ""].filter(Boolean).join(" "), MAXIMO) || null
    );
  }
  if (tipo.startsWith("etapa")) {
    const anterior = texto(primeiro(dados, ["anterior", "de"]));
    const novo = texto(primeiro(dados, ["novo", "para"]));
    const por = texto(dados["por"]);
    if (!anterior && !novo) return null;
    return `${rotuloEtapa(anterior)} → ${rotuloEtapa(novo)}${por ? ` · por ${por}` : ""}`;
  }
  if (tipo.startsWith("score")) {
    const anterior = texto(primeiro(dados, ["anterior", "de"]));
    const novo = texto(primeiro(dados, ["novo", "para", "score"]));
    const motivo = texto(primeiro(dados, ["motivo", "razao"]));
    return (
      cortar(
        [anterior !== "" ? `de ${anterior} para ${novo}` : novo, motivo]
          .filter(Boolean)
          .join(" · "),
        MAXIMO,
      ) || null
    );
  }
  if (tipo.startsWith("regua")) {
    const passo = texto(primeiro(dados, ["passo", "ordem"]));
    const sequencia = texto(primeiro(dados, ["sequencia", "sequencia_nome", "nome"]));
    return [sequencia, passo ? `passo ${passo}` : ""].filter(Boolean).join(" · ") || null;
  }
  if (tipo.startsWith("erro")) {
    return (
      cortar(
        texto(primeiro(dados, ["mensagem", "erro", "message", "detalhe"])) || texto(dados),
        MAXIMO,
      ) || null
    );
  }
  const pares = Object.entries(dados).slice(0, 4);
  if (pares.length === 0) return null;
  return cortar(pares.map(([k, v]) => `${k}: ${texto(v)}`).join(" · "), MAXIMO);
}
