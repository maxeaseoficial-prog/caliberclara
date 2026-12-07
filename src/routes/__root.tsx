import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

import appCss from "../styles.css?url";
import { Marca } from "../components/ui-kit/Marca";

// Fonte do sistema: Montserrat (a mesma dos Reels) e IBM Plex Mono para código.
const URL_FONTES =
  "https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500&display=swap";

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
          <span className="font-display text-base font-bold">Cáliber Clara</span>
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

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();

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
      { name: "theme-color", content: "#F4EFE6" },
      { name: "color-scheme", content: "light" },
      { title: "Cáliber Clara" },
      { name: "description", content: "Cáliber Clara: SDR de IA que prospecta, nutre leads e alimenta o CRM." },
      { property: "og:title", content: "Cáliber Clara" },
      { property: "og:description", content: "Cáliber Clara: SDR de IA que prospecta, nutre leads e alimenta o CRM." },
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
