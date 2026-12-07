// SDR Kit · Catálogo: produtos e condições de pagamento e frete (o que o agente pode oferecer)
import { createFileRoute } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/ui-kit/PageHeader";
import { TabelaCondicoes } from "@/components/catalogo/TabelaCondicoes";
import { TabelaProdutos } from "@/components/catalogo/TabelaProdutos";

export const Route = createFileRoute("/_app/catalogo")({
  head: () => ({ meta: [{ title: "Catálogo · SDR Kit" }] }),
  component: Catalogo,
});

function Catalogo() {
  return (
    <div className="animate-surgir mx-auto max-w-6xl space-y-6 p-6">
      <PageHeader
        eyebrow="Loja"
        titulo="Catálogo"
        descricao="O que o agente oferece e como o cliente pode pagar. Clique numa célula para editar."
      />

      <Tabs defaultValue="produtos">
        <TabsList>
          <TabsTrigger value="produtos">Produtos</TabsTrigger>
          <TabsTrigger value="condicoes">Condições de pagamento e frete</TabsTrigger>
        </TabsList>
        <TabsContent value="produtos" className="mt-5">
          <TabelaProdutos />
        </TabsContent>
        <TabsContent value="condicoes" className="mt-5">
          <TabelaCondicoes />
        </TabsContent>
      </Tabs>
    </div>
  );
}
