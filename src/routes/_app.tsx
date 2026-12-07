// SDR Kit · rota de layout sem caminho próprio: exige sessão e envolve as telas com o AppLayout.
// ssr: false porque as telas usam window, sessionStorage e realtime (as filhas herdam).
//
// Sem sessão: navegação completa para /auth (window.location.replace). Um redirect do router
// aqui faria o cliente renderizar o formulário de login por cima do HTML vazio que o servidor
// mandou para esta rota (ssr: false), e o React acusaria "hydration mismatch". Com a navegação
// completa, o servidor renderiza o /auth de verdade.
//
// Com sessão: o estado da configuração inicial é aquecido no cache aqui; quem decide abrir o
// assistente (modal de cristal por cima do Painel) é o AppLayout, lendo esse mesmo cache.
import { createFileRoute, redirect } from "@tanstack/react-router";
import AppLayout from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { lerEstadoOnboarding } from "@/lib/onboarding";

async function irParaLogin(): Promise<never> {
  if (typeof window !== "undefined") {
    window.location.replace("/auth");
    // Segura o router até o navegador trocar de página: nada desta rota chega a renderizar.
    await new Promise<never>(() => undefined);
  }
  throw redirect({ to: "/auth", replace: true });
}

export const Route = createFileRoute("/_app")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    let temSessao = false;
    try {
      const { data } = await supabase.auth.getSession();
      temSessao = !!data.session;
    } catch {
      temSessao = false;
    }
    if (!temSessao) await irParaLogin();

    // Aquece o cache: o AppLayout lê `opcoesOnboarding` sem esperar o banco.
    await lerEstadoOnboarding(context.queryClient);
  },
  component: AppLayout,
});
