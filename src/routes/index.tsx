// Cáliber Clara · raiz: com sessão vai para o Painel, sem sessão vai para o login.
// Renderiza com SSR ligado um placeholder idêntico no servidor e no navegador; a decisão
// (que depende da sessão guardada no navegador) acontece num useEffect, depois da hidratação.
// Assim o HTML do servidor e o primeiro render do cliente batem e não há "hydration mismatch".
import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Marca } from "@/components/ui-kit/Marca";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cáliber Clara" },
      {
        name: "description",
        content: "Agente de vendas no WhatsApp: painel, conversas, CRM, catálogo, pedidos e régua.",
      },
    ],
  }),
  component: Inicio,
});

function Inicio() {
  const navigate = useNavigate();

  useEffect(() => {
    let ativo = true;
    const ir = (para: "/painel" | "/auth") => {
      if (ativo) void navigate({ to: para, replace: true });
    };
    supabase.auth
      .getSession()
      .then(({ data }) => ir(data.session ? "/painel" : "/auth"))
      .catch(() => ir("/auth"));
    return () => {
      ativo = false;
    };
  }, [navigate]);

  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background text-sm text-muted-foreground"
      aria-busy="true"
    >
      <Marca tamanho={36} />
      <span>Carregando…</span>
    </main>
  );
}
