// SDR Kit · Onboarding › passo 5, Pagamento (opcional): chaves do Asaas no cofre e o endereço do
// webhook para cadastrar lá. "Concluir" fica no assistente.
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PainelIntegracoes } from "@/components/integracoes/PainelIntegracoes";
import type { PropsPasso } from "@/lib/onboarding";
import { URL_FUNCOES, copiarTexto } from "@/lib/plataforma";

const URL_WEBHOOK = `${URL_FUNCOES}/asaas-webhook`;

export function PassoPagamento({ registrarSalvar }: PropsPasso) {
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    // As chaves gravam na hora pelo cofre; concluir não depende delas.
    registrarSalvar(async () => true);
  }, [registrarSalvar]);

  const copiar = async () => {
    const ok = await copiarTexto(URL_WEBHOOK);
    if (!ok) {
      toast.error("Não foi possível copiar. Selecione o endereço e copie manualmente.");
      return;
    }
    setCopiado(true);
    toast.success("Endereço copiado.");
    window.setTimeout(() => setCopiado(false), 2000);
  };

  return (
    <div className="space-y-8">
      <p className="text-sm text-muted-foreground">
        Com o Asaas, a atendente gera o link de pagamento (PIX, boleto e cartão) e sabe na hora que
        o cliente pagou. É opcional: sem ele, ela combina o pagamento e você fecha por fora. Dá para
        configurar depois em Configurações › Pagamento.
      </p>

      <section className="space-y-3">
        <p className="eyebrow">Cofre</p>
        <h3 className="titulo-bloco">Conta do Asaas</h3>
        <PainelIntegracoes provedores={["asaas"]} compacto />
      </section>

      <section className="space-y-3">
        <p className="eyebrow">Webhook</p>
        <h3 className="titulo-bloco">Aviso de pagamento</h3>
        <p className="text-sm text-muted-foreground">
          No Asaas, em <strong className="text-foreground">Integrações › Webhooks</strong>, cadastre
          este endereço marcando os eventos de cobrança recebida e confirmada, com o mesmo token que
          você salvou acima em "Token do webhook".
        </p>
        <div className="flex max-w-2xl gap-2">
          <Input
            readOnly
            value={URL_WEBHOOK}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Endereço do webhook"
            className="font-mono text-xs"
          />
          <Button variant="outline" onClick={() => void copiar()}>
            {copiado ? <Check className="text-primary" aria-hidden /> : <Copy aria-hidden />}
            Copiar
          </Button>
        </div>
      </section>
    </div>
  );
}

export default PassoPagamento;
