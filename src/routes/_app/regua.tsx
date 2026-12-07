// Cáliber Clara · Régua (em construção).
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/regua")({
  head: () => ({ meta: [{ title: "Régua · Cáliber Clara" }] }),
  component: () => (
    <div className="p-6 md:p-8">
      <h1 className="titulo-pagina">Régua</h1>
      <p className="mt-1 text-sm text-muted-foreground">Sequências de mensagens para nutrir e reativar leads.</p>
      <div className="mt-6 rounded-xl border border-dashed border-border-forte bg-card p-10 text-center text-sm text-muted-foreground">
        Em construção.
      </div>
    </div>
  ),
});
