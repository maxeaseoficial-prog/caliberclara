// Cáliber Clara · CRM (modo teste: leads de exemplo, mudanças só na tela).
import { createFileRoute } from "@tanstack/react-router";
import { CrmInterativo } from "@/components/crm/CrmInterativo";
import { LEADS_EXEMPLO } from "@/lib/leads-exemplo-crm";

export const Route = createFileRoute("/_app/crm")({
  head: () => ({ meta: [{ title: "Leads · Cáliber Clara" }] }),
  component: () => (
    <div className="space-y-5 p-6 md:p-8">
      <header>
        <h1 className="titulo-pagina">Leads</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Arraste o cartão para mudar de etapa. A borda mostra a temperatura e o selo mostra o canal.
        </p>
      </header>
      <CrmInterativo inicial={LEADS_EXEMPLO} />
    </div>
  ),
});
