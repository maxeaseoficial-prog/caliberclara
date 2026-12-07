// Cáliber Clara · login e cadastro por e-mail e senha. Depois de entrar vai para /painel; se a
// configuração inicial ainda não foi concluída, o assistente abre em modal por cima do Painel.
import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lerEstadoOnboarding } from "@/lib/onboarding";
import { Marca } from "@/components/ui-kit/Marca";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Cáliber Clara" },
      { name: "description", content: "Acesse o Cáliber Clara com seu e-mail e senha." },
      { property: "og:title", content: "Entrar — Cáliber Clara" },
      { property: "og:description", content: "Acesse o Cáliber Clara com seu e-mail e senha." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function entrarNoApp() {
    // Aquece o cache do estado da configuração inicial; o Painel decide se abre o assistente.
    await lerEstadoOnboarding(queryClient);
    void navigate({ to: "/painel", replace: true });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAviso(null);
    setLoading(true);

    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setLoading(false);
      if (error) {
        setError(error.message);
        return;
      }
      await entrarNoApp();
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    if (!data.session) {
      // Confirmação de e-mail ligada: a sessão só existe depois do clique no link.
      setAviso("Cadastro criado. Confirme pelo link que enviamos ao seu e-mail e depois entre.");
      setMode("signin");
      return;
    }
    await entrarNoApp();
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      {/* Halo esmeralda atrás do cartão */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-3xl"
      />

      <div className="animate-surgir relative w-full max-w-sm">
        <div className="vidro rounded-xl p-7">
          <div className="flex items-center gap-3">
            <Marca tamanho={40} titulo="Cáliber Clara" />
            <div>
              <p className="font-display text-xl font-bold leading-none">Cáliber Clara</p>
              <p className="mt-1 text-xs text-muted-foreground">Vendas no WhatsApp, com a Lia</p>
            </div>
          </div>

          <div className="mt-7">
            <p className="eyebrow">{mode === "signin" ? "Acesso" : "Nova conta"}</p>
            <h1 className="titulo-secao mt-1">
              {mode === "signin" ? "Entre no seu cockpit" : "Crie sua conta"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "signin"
                ? "Use o e-mail e a senha da sua loja."
                : "Um e-mail e uma senha bastam para começar."}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="eyebrow">
                E-mail
              </label>
              <Input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@sualoja.com.br"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="eyebrow">
                Senha
              </label>
              <Input
                id="password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="font-mono tracking-wider placeholder:tracking-normal"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-md bg-erro/10 px-3 py-2 text-sm text-erro ring-1 ring-inset ring-erro/25"
              >
                {error}
              </p>
            )}
            {aviso && (
              <p
                role="status"
                className="rounded-md bg-primary/10 px-3 py-2 text-sm text-primary ring-1 ring-inset ring-primary/25"
              >
                {aviso}
              </p>
            )}

            <Button type="submit" size="lg" disabled={loading} className="mt-1 w-full">
              {loading ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <ArrowRight aria-hidden />
              )}
              {loading ? "Aguarde…" : mode === "signin" ? "Entrar" : "Cadastrar"}
            </Button>
          </form>

          <button
            type="button"
            onClick={() => {
              setMode(mode === "signin" ? "signup" : "signin");
              setError(null);
              setAviso(null);
            }}
            className="mt-5 w-full cursor-pointer text-center text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            {mode === "signin" ? "Não tem conta? Cadastre-se" : "Já tem conta? Entre"}
          </button>
        </div>

        <p className="mt-5 text-center text-xs text-muted-foreground/80">
          Painel, conversas, CRM, catálogo, pedidos e régua num só lugar.
        </p>
      </div>
    </main>
  );
}
