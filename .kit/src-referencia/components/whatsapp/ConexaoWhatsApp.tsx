// SDR Kit · placeholder da etapa 1: a conexão real (QR, código de pareamento, função
// evolution-conectar) chega na etapa 2 e sobrescreve este arquivo. Enquanto isso, o passo
// "WhatsApp" do onboarding e a tela Configurações só guardam o servidor no cofre.
import { PainelIntegracoes } from "@/components/integracoes/PainelIntegracoes";

export function ConexaoWhatsApp() {
  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-medium">Guarde o servidor agora; a leitura do QR chega na próxima etapa.</p>
        <p className="mt-1">
          Cole o endereço e a chave do seu servidor Evolution API. Ficam no cofre e ninguém vê
          depois de salvos. Assim que a etapa 2 do kit for aplicada, esta tela passa a mostrar o QR
          para conectar o número.
        </p>
      </div>
      <PainelIntegracoes provedores={["evolution"]} />
    </div>
  );
}

export default ConexaoWhatsApp;
