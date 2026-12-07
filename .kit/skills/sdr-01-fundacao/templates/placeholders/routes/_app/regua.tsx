// SDR Kit · placeholder da etapa 1: a tela real chega na etapa 6 e sobrescreve este arquivo.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/regua")({
  head: () => ({ meta: [{ title: "Régua · SDR Kit" }] }),
  component: () => (
    <p className="p-6 text-sm text-muted-foreground">Régua chega na etapa 6 do SDR Kit.</p>
  ),
});
