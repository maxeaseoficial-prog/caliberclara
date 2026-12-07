// Cáliber Clara · Conversas (em construção).
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/conversas")({
  head: () => ({ meta: [{ title: "Conversas · Cáliber Clara" }] }),
  component: () => (
    <div className="p-6 md:p-8">
      <h1 className="titulo-pagina">Conversas</h1>
      <p className="mt-1 text-sm text-muted-foreground">As conversas da Clara com os leads, em todos os canais.</p>
      <div className="mt-6 rounded-xl border border-dashed border-border-forte bg-card p-10 text-center text-sm text-muted-foreground">
        Em construção.
      </div>
    </div>
  ),
});
