// SDR Kit · placeholder da etapa 1: a tela real chega na etapa 2 e sobrescreve este arquivo.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações · SDR Kit" }] }),
  // A lista de conversas linka com search={{ aba: "whatsapp" }}: o tipo precisa existir desde a etapa 1.
  validateSearch: (busca: Record<string, unknown>): { aba?: string } => {
    const aba = busca["aba"];
    return typeof aba === "string" && aba ? { aba } : {};
  },
  component: () => (
    <p className="p-6 text-sm text-muted-foreground">Configurações chega na etapa 2 do SDR Kit.</p>
  ),
});
