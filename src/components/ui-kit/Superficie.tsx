// SDR Kit · card de vidro. `padrao` é a superfície do dia a dia, `vidro` tem blur de verdade
// (para flutuar sobre conteúdo), `destaque` ganha borda no acento e brilho.
import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type VarianteSuperficie = "padrao" | "vidro" | "destaque";

const CLASSES: Record<VarianteSuperficie, string> = {
  padrao: "bg-card border border-border shadow-card",
  vidro: "vidro",
  destaque: "bg-card border border-primary/30 shadow-card ring-1 ring-inset ring-primary/15",
};

interface Props extends HTMLAttributes<HTMLDivElement> {
  variante?: VarianteSuperficie;
  /** Sem padding interno (para tabelas e listas que encostam na borda). */
  semPadding?: boolean;
}

export const Superficie = forwardRef<HTMLDivElement, Props>(function Superficie(
  { variante = "padrao", semPadding = false, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn("rounded-lg", CLASSES[variante], !semPadding && "p-5", className)}
      {...props}
    />
  );
});

export default Superficie;
