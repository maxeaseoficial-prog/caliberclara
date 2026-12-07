// SDR Kit · placeholder da etapa 1: a tela real chega na etapa 2 e sobrescreve este arquivo.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/conversas")({
  head: () => ({ meta: [{ title: "Conversas · SDR Kit" }] }),
  // Painel, CRM e Pedidos já linkam com search={{ lead }}: o tipo precisa existir desde a etapa 1.
  validateSearch: (
    busca: Record<string, unknown>,
  ): { lead?: string; aba?: "conversas" | "simulador" } => {
    const lead = busca["lead"];
    const aba = busca["aba"];
    return {
      ...(typeof lead === "string" && lead ? { lead } : {}),
      ...(aba === "simulador" || aba === "conversas" ? { aba } : {}),
    };
  },
  component: () => (
    <p className="p-6 text-sm text-muted-foreground">Conversas chega na etapa 2 do SDR Kit.</p>
  ),
});
