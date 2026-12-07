// SDR Kit · pílula semântica (temperatura, humano, régua, erro, acento). Só tokens.
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type TomPill =
  "neutro" | "quente" | "morno" | "frio" | "humano" | "regua" | "erro" | "primario";

const CLASSES: Record<TomPill, string> = {
  neutro: "bg-accent text-muted-foreground ring-border",
  quente: "bg-quente/15 text-quente ring-quente/25",
  morno: "bg-morno/15 text-morno ring-morno/25",
  frio: "bg-frio/15 text-frio ring-frio/25",
  humano: "bg-humano/15 text-humano ring-humano/25",
  regua: "bg-regua/15 text-regua ring-regua/25",
  erro: "bg-erro/15 text-erro ring-erro/30",
  primario: "bg-primary/15 text-primary ring-primary/25",
};

const PONTO: Record<TomPill, string> = {
  neutro: "bg-muted-foreground",
  quente: "bg-quente",
  morno: "bg-morno",
  frio: "bg-frio",
  humano: "bg-humano",
  regua: "bg-regua",
  erro: "bg-erro",
  primario: "bg-primary",
};

interface Props extends HTMLAttributes<HTMLSpanElement> {
  tom: TomPill;
  children: ReactNode;
  /** Mostra um ponto colorido antes do texto. */
  ponto?: boolean;
  tamanho?: "sm" | "md";
}

export function Pill({ tom, children, ponto = false, tamanho = "md", className, ...props }: Props) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-medium ring-1 ring-inset",
        tamanho === "sm"
          ? "px-2 py-px text-[10px] leading-4"
          : "px-2.5 py-0.5 text-[11px] leading-4",
        CLASSES[tom],
        className,
      )}
      {...props}
    >
      {ponto && <span className={cn("h-1.5 w-1.5 rounded-full", PONTO[tom])} aria-hidden />}
      {children}
    </span>
  );
}

export default Pill;
