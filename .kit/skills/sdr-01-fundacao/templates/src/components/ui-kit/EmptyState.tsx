// SDR Kit · estado vazio com ilustração em SVG inline (anéis + balão + faísca), título,
// descrição e uma ação opcional. Sem imagem externa.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface Props {
  titulo: string;
  descricao?: string | undefined;
  acao?: ReactNode;
  /** Ícone ou ilustração própria; sem ele usa a ilustração padrão. */
  ilustracao?: ReactNode;
  /** Compacto: menos altura, ilustração menor. */
  compacto?: boolean;
  className?: string;
}

function Ilustracao({ tamanho }: { tamanho: number }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
      className="text-primary"
    >
      <circle
        cx="60"
        cy="60"
        r="56"
        stroke="currentColor"
        strokeOpacity="0.1"
        strokeDasharray="3 6"
      />
      <circle cx="60" cy="60" r="42" stroke="currentColor" strokeOpacity="0.16" />
      <circle cx="60" cy="60" r="28" fill="currentColor" fillOpacity="0.08" />
      <path
        d="M42 72V50.5A6.5 6.5 0 0 1 48.5 44h23a6.5 6.5 0 0 1 6.5 6.5v11a6.5 6.5 0 0 1-6.5 6.5H55.4l-9.9 7.8A2.2 2.2 0 0 1 42 74Z"
        fill="currentColor"
        fillOpacity="0.9"
      />
      <path
        d="M58 50l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6L58 50Z"
        fill="var(--color-background)"
        fillOpacity="0.9"
      />
      <circle cx="96" cy="30" r="2.5" fill="currentColor" fillOpacity="0.5" />
      <circle cx="24" cy="90" r="1.8" fill="currentColor" fillOpacity="0.4" />
      <circle cx="102" cy="82" r="1.5" fill="currentColor" fillOpacity="0.35" />
    </svg>
  );
}

export function EmptyState({
  titulo,
  descricao,
  acao,
  ilustracao,
  compacto = false,
  className,
}: Props) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-border-forte bg-input/60 px-6 text-center",
        compacto ? "py-8" : "py-12",
        className,
      )}
    >
      <div
        className={cn(
          "mb-3 text-muted-foreground",
          // Ícone próprio: normaliza o tamanho. A ilustração padrão já vem dimensionada.
          ilustracao && (compacto ? "[&>svg]:h-8 [&>svg]:w-8" : "[&>svg]:h-10 [&>svg]:w-10"),
        )}
      >
        {ilustracao ?? <Ilustracao tamanho={compacto ? 76 : 104} />}
      </div>
      <p className="titulo-bloco">{titulo}</p>
      {descricao && (
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{descricao}</p>
      )}
      {acao && <div className="mt-4 flex flex-wrap justify-center gap-2">{acao}</div>}
    </div>
  );
}

export default EmptyState;
