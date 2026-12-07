// SDR Kit · tela Configurações com abas: Loja, Persona, WhatsApp, Integrações, Pagamento.
// A aba fica na URL (?aba=whatsapp) para links diretos.
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/ui-kit/PageHeader";
import { mensagemDeErro } from "@/lib/banco";
import { refazerOnboarding } from "@/lib/onboarding";
import { AbaLoja } from "@/components/configuracoes/AbaLoja";
import { AbaPersona } from "@/components/configuracoes/AbaPersona";
import { AbaPagamento } from "@/components/configuracoes/AbaPagamento";
import { ConexaoWhatsApp } from "@/components/whatsapp/ConexaoWhatsApp";
import { PainelIntegracoes } from "@/components/integracoes/PainelIntegracoes";

const ABAS = ["loja", "persona", "whatsapp", "integracoes", "pagamento"] as const;
type Aba = (typeof ABAS)[number];

export interface BuscaConfiguracoes {
  aba?: string;
}

function abaValida(v: string | null | undefined): Aba {
  return (ABAS as readonly string[]).includes(v ?? "") ? (v as Aba) : "loja";
}

export const Route = createFileRoute("/_app/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações · SDR Kit" }] }),
  validateSearch: (busca: Record<string, unknown>): BuscaConfiguracoes => {
    const aba = busca["aba"];
    return typeof aba === "string" && aba ? { aba } : {};
  },
  component: Configuracoes,
});

function Configuracoes() {
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const aba = abaValida(busca.aba);
  const [refazendo, setRefazendo] = useState(false);

  const mudarAba = (v: string) => {
    void navigate({ search: v === "loja" ? {} : { aba: v }, replace: true });
  };

  const refazer = async () => {
    setRefazendo(true);
    try {
      await refazerOnboarding(qc);
      toast.message("Configuração inicial reaberta. Nada do que já está salvo se perde.");
      void navigate({ to: "/painel", search: { configurar: 1 } });
    } catch (e) {
      toast.error(`Não foi possível reabrir a configuração inicial: ${mensagemDeErro(e)}`);
    } finally {
      setRefazendo(false);
    }
  };

  return (
    <div className="animate-surgir mx-auto w-full max-w-4xl space-y-6 p-6">
      <PageHeader
        eyebrow="Configurações"
        titulo="Configurações"
        descricao="Loja, atendente, WhatsApp, integrações e pagamento."
        acoes={
          <Button variant="ghost" size="sm" onClick={() => void refazer()} disabled={refazendo}>
            {refazendo ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <RotateCcw aria-hidden />
            )}
            Refazer configuração inicial
          </Button>
        }
      />

      <Tabs value={aba} onValueChange={mudarAba}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="loja">Loja</TabsTrigger>
          <TabsTrigger value="persona">Persona</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
          <TabsTrigger value="integracoes">Integrações</TabsTrigger>
          <TabsTrigger value="pagamento">Pagamento</TabsTrigger>
        </TabsList>

        <TabsContent value="loja" className="pt-5">
          <AbaLoja />
        </TabsContent>
        <TabsContent value="persona" className="pt-5">
          <AbaPersona />
        </TabsContent>
        <TabsContent value="whatsapp" className="pt-5">
          <ConexaoWhatsApp />
        </TabsContent>
        <TabsContent value="integracoes" className="pt-5">
          <p className="mb-5 text-sm text-muted-foreground">
            Chaves ficam no cofre do banco. Depois de salvas, ninguém vê o valor, nem esta tela.
          </p>
          <PainelIntegracoes />
        </TabsContent>
        <TabsContent value="pagamento" className="pt-5">
          <AbaPagamento />
        </TabsContent>
      </Tabs>
    </div>
  );
}
