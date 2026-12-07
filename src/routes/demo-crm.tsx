// Cáliber Clara · prévia do CRM (dados de exemplo, sem Supabase).
import { createFileRoute } from "@tanstack/react-router";
import { BarraLateral } from "@/components/layout/BarraLateral";
import { CrmInterativo } from "@/components/crm/CrmInterativo";
import { LEADS_EXEMPLO } from "@/lib/leads-exemplo-crm";

export const Route = createFileRoute("/demo-crm")({
  head: () => ({ meta: [{ title: "Prévia do CRM · Cáliber Clara" }] }),
  component: () => (
    <div className="flex h-screen">
      <BarraLateral nomeLoja="Cáliber" emailUsuario="leo@caliber.com" />
      <main className="flex-1 overflow-y-auto">
        <div className="space-y-5 p-8">
          <header>
            <h1 className="titulo-pagina">Leads</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Arraste o cartão para mudar de etapa. A borda mostra a temperatura e o selo mostra o canal.
            </p>
          </header>
          <CrmInterativo inicial={LEADS_EXEMPLO} />
        </div>
      </main>
    </div>
  ),
});
