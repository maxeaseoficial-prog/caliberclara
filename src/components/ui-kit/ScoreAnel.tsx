// SDR Kit · anel de score (0–100) colorido pela temperatura. SVG puro, sem biblioteca.
import { cn } from "@/lib/utils";

export type TemperaturaAnel = "frio" | "morno" | "quente";

const COR: Record<TemperaturaAnel, string> = {
  frio: "text-frio",
  morno: "text-morno",
  quente: "text-quente",
};

/** Sem temperatura informada, deriva do score: <40 frio, <70 morno, senão quente. */
export function temperaturaDoScore(score: number): TemperaturaAnel {
  if (score < 40) return "frio";
  if (score < 70) return "morno";
  return "quente";
}

interface Props {
  valor: number | null | undefined;
  temperatura?: TemperaturaAnel | string | null | undefined;
  /** Diâmetro em px. */
  tamanho?: number;
  /** Espessura do traço em px. */
  traco?: number;
  /** Mostra o número no centro (some em anéis muito pequenos). */
  mostrarValor?: boolean;
  className?: string;
  rotulo?: string;
}

function temperaturaValida(v: unknown, score: number): TemperaturaAnel {
  return v === "frio" || v === "morno" || v === "quente" ? v : temperaturaDoScore(score);
}

export function ScoreAnel({
  valor,
  temperatura,
  tamanho = 40,
  traco = 3,
  mostrarValor,
  className,
  rotulo = "Score",
}: Props) {
  const score = Math.max(0, Math.min(100, Math.round(Number(valor ?? 0)) || 0));
  const tom = temperaturaValida(temperatura, score);
  const raio = (tamanho - traco) / 2;
  const circunferencia = 2 * Math.PI * raio;
  const preenchido = (score / 100) * circunferencia;
  const comNumero = mostrarValor ?? tamanho >= 32;
  const fonte = Math.max(9, Math.round(tamanho * 0.3));

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        COR[tom],
        className,
      )}
      style={{ width: tamanho, height: tamanho }}
      role="img"
      aria-label={`${rotulo} ${score} de 100`}
      title={`${rotulo} ${score}`}
    >
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} aria-hidden>
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={raio}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.18"
          strokeWidth={traco}
        />
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={raio}
          fill="none"
          stroke="currentColor"
          strokeWidth={traco}
          strokeLinecap="round"
          strokeDasharray={`${preenchido} ${circunferencia - preenchido}`}
          transform={`rotate(-90 ${tamanho / 2} ${tamanho / 2})`}
          className="transition-[stroke-dasharray] duration-200 ease-out"
        />
      </svg>
      {comNumero && (
        <span
          className="num absolute inset-0 flex items-center justify-center font-display font-semibold leading-none"
          style={{ fontSize: fonte }}
        >
          {score}
        </span>
      )}
    </span>
  );
}

export default ScoreAnel;
