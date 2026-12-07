// SDR Kit · Régua de nutrição: sequências por motivo e quem está inscrito nelas
import { createFileRoute } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/ui-kit/PageHeader";
import { AbaInscricoes } from "@/components/regua/AbaInscricoes";
import { AbaSequencias } from "@/components/regua/AbaSequencias";

export const Route = createFileRoute("/_app/regua")({
  head: () => ({ meta: [{ title: "Régua · SDR Kit" }] }),
  component: Regua,
});

function Regua() {
  return (
    <div className="animate-surgir mx-auto max-w-5xl space-y-6 p-6">
      <PageHeader
        eyebrow="Automação"
        titulo="Régua"
        descricao="Mensagens automáticas para quem sumiu, achou caro ou não pagou o link. O agente escreve cada uma na hora, seguindo o objetivo do passo."
      />

      <Tabs defaultValue="sequencias">
        <TabsList>
          <TabsTrigger value="sequencias">Sequências</TabsTrigger>
          <TabsTrigger value="inscricoes">Inscrições</TabsTrigger>
        </TabsList>
        <TabsContent value="sequencias" className="mt-5">
          <AbaSequencias />
        </TabsContent>
        <TabsContent value="inscricoes" className="mt-5">
          <AbaInscricoes />
        </TabsContent>
      </Tabs>
    </div>
  );
}
