// SDR Kit · placeholder da etapa 1: a tela real chega na etapa 5 e sobrescreve este arquivo.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/pedidos")({
  head: () => ({ meta: [{ title: "Pedidos · SDR Kit" }] }),
  component: () => (
    <p className="p-6 text-sm text-muted-foreground">Pedidos chega na etapa 5 do SDR Kit.</p>
  ),
});
