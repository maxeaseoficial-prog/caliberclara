// SDR Kit · tela Equipe: vendedores (com WhatsApp próprio) e gatilhos de transferência.
// No mount grava o endereço do app em `configuracoes.url_app` (link do briefing para o vendedor).
import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/ui-kit";
import { Gatilhos } from "@/components/equipe/Gatilhos";
import { Vendedores } from "@/components/equipe/Vendedores";
import { registrarUrlApp } from "@/lib/equipe";

export const Route = createFileRoute("/_app/equipe")({
  head: () => ({ meta: [{ title: "Equipe · SDR Kit" }] }),
  component: Equipe,
});

function Equipe() {
  useEffect(() => {
    void registrarUrlApp();
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-10 p-6">
      <PageHeader
        eyebrow="Automação"
        titulo="Equipe e transferência"
        descricao="Quem assume quando a atendente precisa de uma pessoa, e quando isso acontece."
      />
      <Vendedores />
      <Gatilhos />
    </div>
  );
}
