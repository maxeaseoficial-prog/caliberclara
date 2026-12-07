// SDR Kit · Onboarding › passo 3, WhatsApp (opcional): explica a Evolution API e reaproveita a
// tela de conexão (cofre com URL e chave; depois QR ou código de pareamento).
import { useEffect } from "react";
import { MessageCircle } from "lucide-react";
import { ConexaoWhatsApp } from "@/components/whatsapp/ConexaoWhatsApp";
import { Superficie } from "@/components/ui-kit/Superficie";
import type { PropsPasso } from "@/lib/onboarding";

export function PassoWhatsApp({ registrarSalvar }: PropsPasso) {
  useEffect(() => {
    // A conexão grava sozinha (cofre e instância); avançar não depende de nada aqui.
    registrarSalvar(async () => true);
  }, [registrarSalvar]);

  return (
    <div className="space-y-6">
      <Superficie className="flex gap-3 p-4 text-sm">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary">
          <MessageCircle className="h-4 w-4" aria-hidden />
        </span>
        <div className="space-y-1">
          <p className="font-medium">O que é a Evolution API</p>
          <p className="text-muted-foreground">
            É o serviço que faz a ponte entre este app e o WhatsApp da loja: você lê um QR code com
            o celular, como no WhatsApp Web, e as mensagens passam a entrar e sair por aqui.
          </p>
          <p className="text-muted-foreground">
            Precisa de um servidor Evolution no ar (contratado pronto ou instalado com um clique no
            Railway) e da URL e da chave dele. Dá para pular agora e conectar depois em
            Configurações › WhatsApp.
          </p>
        </div>
      </Superficie>

      <ConexaoWhatsApp />
    </div>
  );
}

export default PassoWhatsApp;
