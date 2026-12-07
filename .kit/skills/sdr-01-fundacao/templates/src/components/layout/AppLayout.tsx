// SDR Kit · moldura do app: barra lateral em vidro no computador, menu deslizante no celular,
// e o assistente de configuração inicial em modal de cristal por cima da tela quando
// `onboarding_concluido = false` (ou ao abrir /painel?configurar=1).
// No primeiro render grava o endereço das funções na tabela ambiente (registrarAmbiente).
import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Menu, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { Marca } from "@/components/ui-kit/Marca";
import { AssistenteConfiguracao } from "@/components/onboarding/AssistenteConfiguracao";
import { supabase } from "@/integrations/supabase/client";
import { registrarAmbiente } from "@/lib/plataforma";
import { banco } from "@/lib/banco";
import { opcoesOnboarding } from "@/lib/onboarding";
import { BarraLateral } from "./BarraLateral";

const NOME_PADRAO = "Minha loja";
const CHAVE_ADIADO = "sdr-kit:configuracao-adiada";

function lerAdiado(): boolean {
  try {
    return typeof window !== "undefined" && window.sessionStorage.getItem(CHAVE_ADIADO) === "1";
  } catch {
    return false;
  }
}

function gravarAdiado(valor: boolean) {
  try {
    if (typeof window === "undefined") return;
    if (valor) window.sessionStorage.setItem(CHAVE_ADIADO, "1");
    else window.sessionStorage.removeItem(CHAVE_ADIADO);
  } catch {
    // sem sessionStorage (modo privado restrito): a faixa some ao recarregar, nada grave
  }
}

export default function AppLayout() {
  const [menuAberto, setMenuAberto] = useState(false);
  const [adiado, setAdiado] = useState(lerAdiado);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Cron e gatilhos do banco chamam as funções pelo endereço gravado aqui.
    // Se falhar agora (sem rede, sem sessão), o próximo acesso tenta de novo.
    try {
      void Promise.resolve(registrarAmbiente()).catch(() => undefined);
    } catch {
      // registrarAmbiente lançou de forma síncrona: nada a fazer na tela
    }
  }, []);

  const { data: nomeLoja } = useQuery({
    queryKey: ["configuracoes", "nome_loja"],
    queryFn: async () => {
      const { data, error } = await banco
        .from("configuracoes")
        .select("nome_loja")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      const nome = (data as { nome_loja?: string | null } | null)?.nome_loja;
      return nome?.trim() || NOME_PADRAO;
    },
    staleTime: 5 * 60_000,
  });
  const nome = nomeLoja ?? NOME_PADRAO;

  const { data: emailUsuario } = useQuery({
    queryKey: ["auth", "email"],
    queryFn: async () => {
      const { data } = await supabase.auth.getSession();
      return data.session?.user.email ?? null;
    },
    staleTime: 10 * 60_000,
  });

  // O beforeLoad do _app já carregou este estado; aqui só se lê do cache.
  const { data: onboarding } = useQuery(opcoesOnboarding);
  const onboardingConcluido = onboarding?.concluido ?? true;

  // /painel?configurar=1 reabre o assistente mesmo depois de concluído ou adiado.
  const configurar = !!(location.search as Record<string, unknown>)["configurar"];
  const assistenteAberto = configurar || (!onboardingConcluido && !adiado);
  const faixaPendente = !onboardingConcluido && !assistenteAberto;

  function limparUrl() {
    if (configurar) void navigate({ to: "/painel", search: {}, replace: true });
  }

  function adiar() {
    gravarAdiado(true);
    setAdiado(true);
    limparUrl();
  }

  function continuar() {
    gravarAdiado(false);
    setAdiado(false);
  }

  function concluir() {
    gravarAdiado(false);
    setAdiado(false);
    limparUrl();
  }

  return (
    <div className="flex h-screen w-full text-foreground">
      <BarraLateral
        nomeLoja={nome}
        onboardingConcluido={onboardingConcluido}
        emailUsuario={emailUsuario}
        className="hidden md:flex"
      />

      <Sheet open={menuAberto} onOpenChange={setMenuAberto}>
        <SheetContent side="left" className="w-[244px] p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <BarraLateral
            nomeLoja={nome}
            onboardingConcluido={onboardingConcluido}
            emailUsuario={emailUsuario}
            aoNavegar={() => setMenuAberto(false)}
            className="w-full border-r-0 bg-transparent shadow-none backdrop-blur-none"
          />
        </SheetContent>
      </Sheet>

      {/* --altura-topo: a tela Conversas desconta a barra do celular (56px) da altura; no computador não há barra. */}
      <div className="flex min-w-0 flex-1 flex-col [--altura-topo:56px] md:[--altura-topo:0px]">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-sidebar px-3 backdrop-blur-xl md:hidden">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Abrir menu"
            onClick={() => setMenuAberto(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>
          <Marca tamanho={22} />
          <span className="truncate text-sm font-medium">{nome}</span>
        </header>

        {faixaPendente && (
          <div
            role="status"
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-primary/20 bg-primary/10 px-4 py-2 text-sm"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden />
              <span className="text-foreground">Configuração inicial pendente</span>
              <span className="text-muted-foreground">
                · a Lia ainda não está pronta para vender
              </span>
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="text-primary hover:text-primary"
              onClick={continuar}
            >
              Continuar
              <ArrowRight aria-hidden />
            </Button>
          </div>
        )}

        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      <AssistenteConfiguracao
        aberto={assistenteAberto}
        estado={onboarding}
        aoAdiar={adiar}
        aoConcluir={concluir}
      />
      <Toaster />
    </div>
  );
}
