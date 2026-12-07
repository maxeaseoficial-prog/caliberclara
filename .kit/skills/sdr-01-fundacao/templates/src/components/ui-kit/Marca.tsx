// SDR Kit · monograma da marca: balão de conversa com uma faísca. SVG inline, sem imagem externa.
// As cores aqui são as únicas literais permitidas fora dos tokens (é a marca, não UI).
import { cn } from "@/lib/utils";

interface Props {
  /** Lado em px (o SVG é quadrado). */
  tamanho?: number;
  className?: string;
  /** Rótulo acessível; vazio = decorativo. */
  titulo?: string;
}

export function Marca({ tamanho = 28, className, titulo = "" }: Props) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      role={titulo ? "img" : undefined}
      aria-label={titulo || undefined}
      aria-hidden={titulo ? undefined : true}
    >
      <defs>
        <linearGradient
          id="sdr-marca-g"
          x1="4"
          y1="4"
          x2="28"
          y2="28"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#5BE0AF" />
          <stop offset="1" stopColor="#1FA97A" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#sdr-marca-g)" />
      <path
        d="M9.5 21.5V11.8c0-1.27 1.03-2.3 2.3-2.3h8.4c1.27 0 2.3 1.03 2.3 2.3v5.4c0 1.27-1.03 2.3-2.3 2.3h-6.1l-3.2 2.6a.9.9 0 0 1-1.4-.6Z"
        fill="#06261B"
        fillOpacity="0.92"
      />
      <path
        d="M16.9 11.4l.86 2.14 2.14.86-2.14.86-.86 2.14-.86-2.14-2.14-.86 2.14-.86.86-2.14Z"
        fill="#E8FFF5"
      />
    </svg>
  );
}

export default Marca;
