// SDR Kit · tile de instrumento: número grande em display tabular, rótulo em caps e um filete
// colorido pelo tom (temperatura, humano) na borda esquerda.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type TomTile = "neutro" | "quente" | "morno" | "frio" | "humano" | "primario";

const FILETE: Record<TomTile, string> = {
  neutro: "bg-muted-foreground/40",
  quente: "bg-quente shadow-[0_0_14px_var(--color-quente)]",
  morno: "bg-morno shadow-[0_0_14px_var(--color-morno)]",
  frio: "bg-frio shadow-[0_0_14px_var(--color-frio)]",
  humano: "bg-humano shadow-[0_0_14px_var(--color-humano)]",
  primario: "bg-primary shadow-filete",
};

const NUMERO: Record<TomTile, string> = {
  neutro: "text-foreground",
  quente: "text-quente",
  morno: "text-morno",
  frio: "text-frio",
  humano: "text-humano",
  primario: "text-primary",
};

interface Props {
  rotulo: string;
  valor: string | number;
  sufixo?: string | undefined;
  tom?: TomTile;
  /** Linha pequena abaixo do número. */
  ajuda?: ReactNode;
  icone?: ReactNode;
  className?: string;
}

export function Tile({ rotulo, valor, sufixo, tom = "neutro", ajuda, icone, className }: Props) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg border border-border bg-card p-4 pl-5 shadow-card",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn("absolute bottom-3 left-0 top-3 w-[3px] rounded-r-full", FILETE[tom])}
      />
      <div className="flex items-start justify-between gap-2">
        <p className="eyebrow truncate">{rotulo}</p>
        {icone && (
          <span className="shrink-0 text-muted-foreground [&>svg]:h-4 [&>svg]:w-4">{icone}</span>
        )}
      </div>
      <p className={cn("mt-2 flex items-baseline gap-1 font-display leading-none", NUMERO[tom])}>
        <span className="num text-[32px] font-bold tracking-tight">{valor}</span>
        {sufixo && <span className="text-sm font-medium text-muted-foreground">{sufixo}</span>}
      </p>
      {ajuda && <p className="mt-2 truncate text-xs text-muted-foreground">{ajuda}</p>}
    </div>
  );
}

export default Tile;
