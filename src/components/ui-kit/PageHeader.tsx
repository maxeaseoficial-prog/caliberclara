// SDR Kit · cabeçalho padrão de página: eyebrow da seção, título em display, subtítulo em muted,
// ações à direita.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface Props {
  eyebrow: string;
  titulo: string;
  descricao?: string | undefined;
  acoes?: ReactNode;
  className?: string;
}

export function PageHeader({ eyebrow, titulo, descricao, acoes, className }: Props) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="titulo-pagina mt-1">{titulo}</h1>
        {descricao && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{descricao}</p>}
      </div>
      {acoes && <div className="flex shrink-0 flex-wrap items-center gap-2">{acoes}</div>}
    </header>
  );
}

export default PageHeader;
