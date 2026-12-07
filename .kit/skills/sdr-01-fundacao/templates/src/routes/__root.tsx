import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Marca } from "../components/ui-kit/Marca";

// Fontes do sistema: display (Bricolage Grotesque), corpo (IBM Plex Sans) e mono (IBM Plex Mono).
const URL_FONTES =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500&display=swap";

const CLASSE_BOTAO_PRIMARIO =
  "inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-brilho transition-colors hover:bg-primary-hover";
const CLASSE_BOTAO_SECUNDARIO =
  "inline-flex h-10 items-center justify-center rounded-md border border-border-forte bg-input px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent";

function Moldura({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="vidro w-full max-w-md rounded-xl p-8 text-center">
        <div className="mx-auto mb-5 flex items-center justify-center gap-2">
          <Marca tamanho={28} />
          <span className="font-display text-base font-bold">SDR Kit</span>
        </div>
        {children}
      </div>
    </div>
  );
}

function NotFoundComponent() {
  return (
    <Moldura>
      <p className="eyebrow">Erro 404</p>
      <h1 className="titulo-pagina mt-2">Página não encontrada</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        O endereço que você abriu não existe ou mudou de lugar.
      </p>
      <div className="mt-6">
        <Link to="/" className={CLASSE_BOTAO_PRIMARIO}>
          Ir para o início
        </Link>
      </div>
    </Moldura>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <Moldura>
      <p className="eyebrow">Algo deu errado</p>
      <h1 className="titulo-secao mt-2">Esta página não carregou</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Algo deu errado do nosso lado. Tente de novo ou volte para o início.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button
          onClick={() => {
            router.invalidate();
            reset();
          }}
          className={CLASSE_BOTAO_PRIMARIO}
        >
          Tentar de novo
        </button>
        <a href="/" className={CLASSE_BOTAO_SECUNDARIO}>
          Ir para o início
        </a>
      </div>
    </Moldura>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#0B1220" },
      { name: "color-scheme", content: "dark" },
      { title: "SDR Kit" },
      { name: "description", content: "SDR Kit: agente de vendas no WhatsApp." },
      { property: "og:title", content: "SDR Kit" },
      { property: "og:description", content: "SDR Kit: agente de vendas no WhatsApp." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: URL_FONTES },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
