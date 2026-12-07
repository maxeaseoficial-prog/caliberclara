// SDR Kit · Configurações › Pagamento: endereço do webhook do Asaas + chaves do Asaas no cofre.
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Superficie } from "@/components/ui-kit/Superficie";
import { PainelIntegracoes } from "@/components/integracoes/PainelIntegracoes";
import { URL_FUNCOES, copiarTexto } from "@/lib/plataforma";

const URL_WEBHOOK = `${URL_FUNCOES}/asaas-webhook`;

export function AbaPagamento() {
  const [copiado, setCopiado] = useState(false);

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
    <div className="space-y-5">
      <Superficie className="space-y-3">
        <div>
          <p className="eyebrow">Webhook</p>
          <h3 className="titulo-bloco mt-0.5">Aviso de pagamento</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Para a Lia saber na hora que o cliente pagou, cadastre este endereço no Asaas em{" "}
          <strong className="text-foreground">Integrações › Webhooks</strong>, marcando os eventos
          de cobrança (recebida e confirmada). Use o mesmo token que você salvar abaixo em "Token do
          webhook".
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
            {copiado ? <Check className="text-primary" /> : <Copy />}
            Copiar
          </Button>
        </div>
      </Superficie>

      <Superficie className="space-y-3">
        <div>
          <p className="eyebrow">Cofre</p>
          <h3 className="titulo-bloco mt-0.5">Conta do Asaas</h3>
        </div>
        <PainelIntegracoes provedores={["asaas"]} compacto />
      </Superficie>
    </div>
  );
}

export default AbaPagamento;
